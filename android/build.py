#!/usr/bin/env python3
"""Arma el APK de Android de MultiWA: el servidor (Node.js) corre dentro del teléfono y la app lo muestra.

No usa Android Studio ni Gradle. Necesita Java 17+ (javac, keytool), npm e internet para bajar:
  - Node.js para Android y sus librerías (paquetes de Termux, packages.termux.dev)
  - build-tools y android.jar (dl.google.com)
  - las dependencias del servidor (npm)

Uso:
  python3 android/build.py                    # APK universal (arm64-v8a + armeabi-v7a)
  python3 android/build.py --abis arm64-v8a   # solo 64 bits (más chico)
  python3 android/build.py --keystore firma.jks
La firma (keystore) se crea sola si no existe, con una contraseña al azar guardada junto a ella (<keystore>.pass)
o la de la variable MULTIWA_KS_PASS. Guarda ambos archivos: sin ellos no se puede actualizar la app instalada.
"""
import argparse
import datetime
import glob
import json
import os
import re
import secrets
import shutil
import struct
import subprocess
import sys
import tarfile
import io
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.join(ROOT, 'android')
TERMUX = 'https://packages.termux.dev/apt/termux-main'
SDK_REPO = 'https://dl.google.com/android/repository/'
ARCH = {'arm64-v8a': 'aarch64', 'armeabi-v7a': 'arm', 'x86_64': 'x86_64'}
PREFIX = 'data/data/com.termux/files/usr'
BUILD_TOOLS = '35.0.0'
PLATFORM = 'android-35'
MIN_SDK, TARGET_SDK = 24, 35
KS_ALIAS = 'multiwa'


def log(*a):
    print('›', *a, flush=True)


def run(cmd, **kw):
    log(re.sub(r'pass:\S+|(-(?:store|key)pass) \S+', lambda m: (m.group(1) or 'pass:') + ' ***', ' '.join(str(c) for c in cmd))[:220])
    subprocess.run([str(c) for c in cmd], check=True, **kw)


def fetch(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    log('bajando', url)
    tmp = dest + '.part'
    with urllib.request.urlopen(url, timeout=300) as r, open(tmp, 'wb') as f:
        shutil.copyfileobj(r, f)
    os.replace(tmp, dest)
    return dest


# ---------------------------------------------------------------- Node.js para Android (Termux)

def termux_index(cache, arch):
    path = os.path.join(cache, 'termux', f'Packages-{arch}')
    fetch(f'{TERMUX}/dists/stable/main/binary-{arch}/Packages', path)
    pk = {}
    for block in open(path, encoding='utf-8').read().split('\n\n'):
        d = {}
        for line in block.splitlines():
            m = re.match(r'^([A-Za-z-]+):\s?(.*)$', line)
            if m:
                d[m.group(1)] = m.group(2)
        if 'Package' in d:
            pk[d['Package']] = d
    return pk


def deb_extract(deb, dest):
    """Extrae data.tar.* de un .deb (formato ar) sin depender de dpkg"""
    data = open(deb, 'rb').read()
    assert data[:8] == b'!<arch>\n', deb
    pos = 8
    while pos < len(data):
        name = data[pos:pos + 16].decode().strip().rstrip('/')
        size = int(data[pos + 48:pos + 58].decode().strip())
        body = data[pos + 60:pos + 60 + size]
        pos += 60 + size + (size & 1)
        if name.startswith('data.tar'):
            with tarfile.open(fileobj=io.BytesIO(body)) as t:
                t.extractall(dest, filter='tar') if sys.version_info >= (3, 12) else t.extractall(dest)
            return
    raise RuntimeError('sin data.tar en ' + deb)


def termux_root(cache, abi):
    arch = ARCH[abi]
    idx = termux_index(cache, arch)
    seen, todo = set(), ['nodejs-lts', 'ca-certificates']
    while todo:
        n = todo.pop()
        if n in seen:
            continue
        seen.add(n)
        d = idx[n]
        for part in d.get('Depends', '').split(','):
            dep = re.sub(r'\s*\(.*\)', '', part.split('|')[0]).strip()
            if dep:
                todo.append(dep)
    root = os.path.join(cache, 'termux', f'root-{arch}')
    stamp = os.path.join(root, '.paquetes')
    want = '\n'.join(sorted(f"{n} {idx[n]['Version']}" for n in seen))
    if os.path.exists(stamp) and open(stamp).read() == want:
        return root, idx['nodejs-lts']['Version']
    shutil.rmtree(root, ignore_errors=True)
    os.makedirs(root)
    for n in sorted(seen):
        f = idx[n]['Filename']
        deb = fetch(f'{TERMUX}/{f}', os.path.join(cache, 'termux', 'debs', arch, os.path.basename(f)))
        deb_extract(deb, root)
    open(stamp, 'w').write(want)
    return root, idx['nodejs-lts']['Version']


def elf_patch(path, rename):
    """Cambia nombres de librerías dentro del ELF sin moverlo de lugar (los nombres nuevos son más cortos).
    Android solo instala archivos lib*.so, así que libssl.so.3 pasa a libssl3.so, etc."""
    data = bytearray(open(path, 'rb').read())
    assert data[:4] == b'\x7fELF' and data[5] == 1, path
    is64 = data[4] == 2
    if is64:
        phoff, = struct.unpack_from('<Q', data, 0x20)
        phentsize, phnum = struct.unpack_from('<HH', data, 0x36)
    else:
        phoff, = struct.unpack_from('<I', data, 0x1C)
        phentsize, phnum = struct.unpack_from('<HH', data, 0x2A)
    loads, dynamic = [], None
    for i in range(phnum):
        o = phoff + i * phentsize
        if is64:
            p_type, _, p_offset, p_vaddr, _, p_filesz, _, _ = struct.unpack_from('<IIQQQQQQ', data, o)
        else:
            p_type, p_offset, p_vaddr, _, p_filesz, _, _, _ = struct.unpack_from('<IIIIIIII', data, o)
        if p_type == 1:
            loads.append((p_vaddr, p_offset, p_filesz))
        elif p_type == 2:
            dynamic = (p_offset, p_filesz)

    def v2o(v):
        for va, off, sz in loads:
            if va <= v < va + sz:
                return v - va + off
        raise ValueError(hex(v))

    ent = 16 if is64 else 8
    tags = []
    for i in range(dynamic[1] // ent):
        tag, val = struct.unpack_from('<qQ' if is64 else '<iI', data, dynamic[0] + i * ent)
        if tag == 0:
            break
        tags.append((tag, val))
    strtab = v2o(next(v for t, v in tags if t == 5))

    def get(o):
        end = data.index(b'\0', strtab + o)
        return data[strtab + o:end].decode()

    def put(o, new):
        old = get(o)
        assert len(new) <= len(old), (old, new)
        data[strtab + o:strtab + o + len(old)] = new.encode() + b'\0' * (len(old) - len(new))

    refs = [v for t, v in tags if t in (1, 14)]  # DT_NEEDED, DT_SONAME
    verneed = [v for t, v in tags if t == 0x6ffffffe]
    if verneed:
        num = next(v for t, v in tags if t == 0x6fffffff)
        o = v2o(verneed[0])
        for _ in range(num):
            _, _, vn_file, _, vn_next = struct.unpack_from('<HHIII', data, o)
            refs.append(vn_file)
            if not vn_next:
                break
            o += vn_next
    needed = [get(v) for t, v in tags if t == 1]  # nombres originales, antes de cambiarlos
    for o in sorted(set(refs)):
        name = get(o)
        if name in rename and rename[name] != name:
            put(o, rename[name])
    for t, v in tags:
        if t in (15, 29):  # RPATH/RUNPATH de Termux: ya no aplica
            old = get(v)
            put(v, '$ORIGIN' if len(old) >= 7 else '')
    open(path, 'wb').write(data)
    return needed


def apk_name(name):
    """libssl.so.3 → libssl3.so; libicuuc.so.79 → libicuuc79.so; libcares.so se queda igual"""
    m = re.match(r'^(lib.+?)\.so\.(\d+)(?:\.\d+)*$', name)
    return f'{m.group(1)}{m.group(2)}.so' if m else name


def build_runtime(cache, work, abi):
    root, version = termux_root(cache, abi)
    usr = os.path.join(root, PREFIX)
    libdir = os.path.join(usr, 'lib')
    out = os.path.join(work, 'lib', abi)
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    # Todos los nombres posibles de las librerías de Termux → nombre dentro del APK
    rename = {}
    for f in os.listdir(libdir):
        if '.so' in f:
            rename[f] = apk_name(f)
    node = os.path.join(out, 'libnode.so')
    shutil.copyfile(os.path.join(usr, 'bin', 'node'), node)
    todo, done = [node], set()
    while todo:
        f = todo.pop()
        if f in done:
            continue
        done.add(f)
        for dep in elf_patch(f, rename):
            src = os.path.join(libdir, dep)
            if not os.path.exists(src):
                continue  # librería del sistema (libc.so, libm.so, libdl.so, liblog.so…)
            dst = os.path.join(out, apk_name(dep))
            if dst not in done and not os.path.exists(dst):
                shutil.copyfile(os.path.realpath(src), dst)
                todo.append(dst)
    for f in os.listdir(out):
        os.chmod(os.path.join(out, f), 0o755)
    cert = os.path.join(usr, 'etc', 'tls', 'cert.pem')
    log(abi, 'node', version, '·', ', '.join(sorted(os.listdir(out))))
    return version, cert


# ---------------------------------------------------------------- Túnel a internet (cloudflared)

CF_VERSION = '2026.12.0'
CF_REPO = 'https://github.com/cloudflare/cloudflared'

# Se agrega a cmd/cloudflared antes de compilar (el nombre NO debe terminar en _android.go: Go lo ignoraría)
CF_ANDROID_GO = r'''// Agregado por MultiWA (android/build.py) para que cloudflared funcione dentro de la app de Android.
package main

import (
	"context"
	"net"
	"os"
	"strings"
	"sync/atomic"
	"time"
)

var (
	multiwaDNS []string
	multiwaCur atomic.Int32
)

func init() {
	if _, err := os.Stat("/etc/resolv.conf"); err == nil && os.Getenv("MULTIWA_DNS") == "" {
		return // Linux normal: no cambia nada
	}
	// Android no tiene /etc/resolv.conf: Go le preguntaría a 127.0.0.1:53 y ningún nombre resolvería.
	// Usa los DNS de la red que pasa la app (MULTIWA_DNS, separados por coma) y después los públicos.
	for _, s := range strings.Split(os.Getenv("MULTIWA_DNS")+",1.1.1.1,8.8.8.8,2606:4700:4700::1111,2001:4860:4860::8888", ",") {
		if s = strings.Trim(strings.TrimSpace(s), "[]"); s != "" {
			multiwaDNS = append(multiwaDNS, net.JoinHostPort(s, "53"))
		}
	}
	dialer := net.Dialer{Timeout: 4 * time.Second}
	net.DefaultResolver.PreferGo = true
	net.DefaultResolver.Dial = func(ctx context.Context, network, _ string) (net.Conn, error) {
		var err error
		for range multiwaDNS {
			i := int(multiwaCur.Load())
			var c net.Conn
			if c, err = dialer.DialContext(ctx, network, multiwaDNS[i]); err == nil {
				if u, ok := c.(*net.UDPConn); ok {
					return multiwaUDP{u, i}, nil
				}
				return c, nil
			}
			multiwaNext(i)
		}
		return nil, err
	}
	// Go busca los certificados raíz en rutas de Linux que Android no tiene
	if os.Getenv("SSL_CERT_FILE") == "" && os.Getenv("SSL_CERT_DIR") == "" {
		os.Setenv("SSL_CERT_DIR", "/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts")
	}
}

// Si un servidor no contesta a tiempo, las siguientes consultas van al que sigue (y ahí se quedan).
func multiwaNext(i int) {
	multiwaCur.CompareAndSwap(int32(i), int32((i+1)%len(multiwaDNS)))
}

type multiwaUDP struct {
	*net.UDPConn
	i int
}

func (c multiwaUDP) Read(b []byte) (int, error) {
	n, err := c.UDPConn.Read(b)
	if ne, ok := err.(net.Error); ok && ne.Timeout() {
		multiwaNext(c.i)
	}
	return n, err
}
'''


def check_static(path):
    """El túnel debe ser un ejecutable estático: sin intérprete ni sección dinámica."""
    with open(path, 'rb') as f:
        data = f.read(1 << 16)
    if data[:4] != b'\x7fELF' or data[4] != 2:
        raise SystemExit('cloudflared: no es un ELF de 64 bits')
    e_phoff = struct.unpack_from('<Q', data, 0x20)[0]
    e_phentsize = struct.unpack_from('<H', data, 0x36)[0]
    e_phnum = struct.unpack_from('<H', data, 0x38)[0]
    for i in range(e_phnum):
        if struct.unpack_from('<I', data, e_phoff + i * e_phentsize)[0] in (2, 3):  # PT_DYNAMIC, PT_INTERP
            raise SystemExit('cloudflared salió dinámico; debe ser estático (CGO_ENABLED=0, sin -buildmode=pie)')


def build_tunnel(cache, work, abi):
    """cloudflared para el modo «Desde internet». Solo arm64. Se compila ESTÁTICO (sin cgo y sin intérprete):
    el kernel lo carga directo. Con el enlazador de Android (/system/bin/linker64) no arranca en Android 10+,
    que rechaza la alineación del TLS de Go («executable's TLS segment is underaligned»).
    Android tampoco tiene /etc/resolv.conf ni certificados donde Go los busca: CF_ANDROID_GO toma los DNS
    que le pasa la app (MULTIWA_DNS) y la app le pasa SSL_CERT_FILE/SSL_CERT_DIR.
    Si no hay Go ni binario en caché, el túnel se omite y la app sigue funcionando sin él."""
    if abi != 'arm64-v8a':
        return None
    cdir = os.path.join(cache, 'cloudflared')
    os.makedirs(cdir, exist_ok=True)
    out_bin = os.path.join(cdir, f'libcloudflared-{CF_VERSION}-estatico-{abi}.so')
    if not os.path.exists(out_bin):
        go = shutil.which('go')
        if not go:
            log(abi, 'túnel omitido (no hay Go para compilar cloudflared)')
            return None
        src = os.path.join(cdir, f'src-{CF_VERSION}')
        if not os.path.isdir(src):
            run(['git', 'clone', '--depth', '1', '--branch', CF_VERSION, CF_REPO, src])
        with open(os.path.join(src, 'cmd', 'cloudflared', 'zz_multiwa_movil.go'), 'w') as f:
            f.write(CF_ANDROID_GO)
        raw = os.path.join(cdir, 'cfd-raw')
        # GOTOOLCHAIN=auto: si el Go instalado es más viejo que el que pide cloudflared, Go baja el correcto
        env = dict(os.environ, CGO_ENABLED='0', GOOS='linux', GOARCH='arm64', GOFLAGS='-trimpath', GOTOOLCHAIN='auto')
        run([go, 'build', '-o', raw,
             '-ldflags', f'-s -w -X main.Version={CF_VERSION} -X github.com/cloudflare/cloudflared/cmd/cloudflared/updater.BuiltForPackageManager=multiwa',
             './cmd/cloudflared'], cwd=src, env=env)
        check_static(raw)
        shutil.move(raw, out_bin)
    dst = os.path.join(work, 'lib', abi, 'libcloudflared.so')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(out_bin, dst)
    os.chmod(dst, 0o755)
    log(abi, 'túnel cloudflared', CF_VERSION, '·', f'{os.path.getsize(dst) // (1024 * 1024)} MB')
    return out_bin


# ---------------------------------------------------------------- Servidor (JavaScript)

JUNK_DIRS = {'test', 'tests', '__tests__', 'docs', 'doc', 'example', 'examples', '.github', 'benchmark', 'benchmarks', 'coverage', '.vscode', 'man'}
JUNK_FILE = re.compile(r'(\.md|\.markdown|\.d\.ts|\.d\.cts|\.d\.mts|\.map|\.ts|\.tsbuildinfo|\.cc|\.cpp|\.c|\.h|\.hpp|\.gyp|\.gypi|\.yml|\.yaml|\.eslintrc.*|\.prettierrc.*|\.npmignore|\.editorconfig|tsconfig\.json|Makefile)$', re.I)


def prune(nm):
    removed = 0
    for dirpath, dirnames, filenames in os.walk(nm, topdown=True):
        for d in list(dirnames):
            if d.lower() in JUNK_DIRS:
                shutil.rmtree(os.path.join(dirpath, d))
                dirnames.remove(d)
                removed += 1
        for f in filenames:
            if JUNK_FILE.search(f) and not f.lower().startswith('license'):
                os.remove(os.path.join(dirpath, f))
                removed += 1
    return removed


def build_server(work, cert):
    stage = os.path.join(work, 'stage')
    shutil.rmtree(stage, ignore_errors=True)
    ign = shutil.ignore_patterns('node_modules', '.env', '*.log', '.DS_Store')
    for app in ('server', 'mail'):
        for part in ('src', 'public'):
            shutil.copytree(os.path.join(ROOT, app, part), os.path.join(stage, app, part), ignore=ign)
        shutil.copyfile(os.path.join(ROOT, app, 'package.json'), os.path.join(stage, app, 'package.json'))
    # Dependencias: las del servidor cubren también las de Correos; van en app/node_modules para ambos
    npm = os.path.join(work, 'npm')
    lock = os.path.join(ROOT, 'server', 'package-lock.json')
    stamp = os.path.join(npm, '.lock')
    if not (os.path.exists(stamp) and open(stamp).read() == open(lock).read()):
        shutil.rmtree(npm, ignore_errors=True)
        os.makedirs(npm)
        shutil.copyfile(os.path.join(ROOT, 'server', 'package.json'), os.path.join(npm, 'package.json'))
        shutil.copyfile(lock, os.path.join(npm, 'package-lock.json'))
        run(['npm', 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], cwd=npm)
        sharp = json.load(open(os.path.join(npm, 'node_modules', 'sharp', 'package.json')))['version'] if os.path.exists(os.path.join(npm, 'node_modules', 'sharp')) else None
        if sharp:  # versión de sharp en WebAssembly: funciona en Android (miniaturas de fotos)
            run(['npm', 'install', '--no-save', '--ignore-scripts', '--no-audit', '--no-fund', f'@img/sharp-wasm32@{sharp}'], cwd=npm)
        open(stamp, 'w').write(open(lock).read())
    nm = os.path.join(stage, 'node_modules')
    shutil.copytree(os.path.join(npm, 'node_modules'), nm, symlinks=False)
    shutil.rmtree(os.path.join(nm, 'better-sqlite3'), ignore_errors=True)
    shutil.copytree(os.path.join(HERE, 'runtime', 'better-sqlite3'), os.path.join(nm, 'better-sqlite3'))
    for d in glob.glob(os.path.join(nm, '@img', 'sharp-*')):
        if not d.endswith('sharp-wasm32'):
            shutil.rmtree(d)
    for d in glob.glob(os.path.join(nm, '.bin')) + glob.glob(os.path.join(nm, '.package-lock.json')):
        shutil.rmtree(d) if os.path.isdir(d) else os.remove(d)
    n = prune(nm)
    shutil.copyfile(os.path.join(HERE, 'runtime', 'android-preload.cjs'), os.path.join(stage, 'android-preload.cjs'))
    shutil.copyfile(cert, os.path.join(stage, 'cacert.pem'))
    open(os.path.join(stage, 'openssl.cnf'), 'w').write('# vacío a propósito\n')
    commit = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    json.dump({'commit': commit, 'built': datetime.datetime.now(datetime.timezone.utc).isoformat()}, open(os.path.join(stage, 'version.json'), 'w'))
    out = os.path.join(work, 'assets', 'app.zip')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    count = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for dirpath, _, filenames in os.walk(stage):
            for f in sorted(filenames):
                full = os.path.join(dirpath, f)
                z.write(full, os.path.relpath(full, stage))
                count += 1
    log(f'servidor: {count} archivos, {n} sobrantes quitados, app.zip {os.path.getsize(out) // 1048576} MB')
    return out, commit


# ---------------------------------------------------------------- Android SDK (solo lo necesario)

def sdk(cache):
    xml = fetch(SDK_REPO + 'repository2-3.xml', os.path.join(cache, 'sdk', 'repository2-3.xml'))
    text = open(xml, encoding='utf-8').read()

    def url_for(path):
        m = re.search(r'<remotePackage path="' + re.escape(path) + r'">(.*?)</remotePackage>', text, re.S)
        if not m:
            raise RuntimeError('no está en el repositorio: ' + path)
        for arch in re.findall(r'<archive>(.*?)</archive>', m.group(1), re.S):
            host = re.search(r'<host-os>([^<]+)</host-os>', arch)
            if host and host.group(1) != 'linux':
                continue
            return SDK_REPO + re.search(r'<url>([^<]+)</url>', arch).group(1)
        raise RuntimeError('sin descarga para linux: ' + path)

    out = {}
    for key, path in (('bt', f'build-tools;{BUILD_TOOLS}'), ('pf', f'platforms;{PLATFORM}')):
        dest = os.path.join(cache, 'sdk', path.replace(';', '-'))
        if not os.path.exists(os.path.join(dest, '.ok')):
            z = fetch(url_for(path), dest + '.zip')
            shutil.rmtree(dest, ignore_errors=True)
            with zipfile.ZipFile(z) as zf:
                zf.extractall(dest)
            for dirpath, _, files in os.walk(dest):
                for f in files:
                    p = os.path.join(dirpath, f)
                    if f in ('aapt2', 'zipalign', 'aapt', 'd8', 'apksigner') or f.endswith('.so'):
                        os.chmod(p, 0o755)
            open(os.path.join(dest, '.ok'), 'w').write('ok')
        out[key] = dest
    find = lambda base, name: next(p for p in glob.glob(os.path.join(base, '**', name), recursive=True))
    return {
        'aapt2': find(out['bt'], 'aapt2'),
        'zipalign': find(out['bt'], 'zipalign'),
        'd8': find(out['bt'], 'd8.jar'),
        'apksigner': find(out['bt'], 'apksigner.jar'),
        'android_jar': find(out['pf'], 'android.jar'),
        'lambda_stubs': find(out['bt'], 'core-lambda-stubs.jar'),
    }


# ---------------------------------------------------------------- Íconos

def icons(work):
    """Íconos de la app a partir de server/public/icons/icon-512.png (normal y adaptable)"""
    from PIL import Image, ImageDraw, ImageFilter
    res = os.path.join(work, 'res-gen')
    shutil.rmtree(res, ignore_errors=True)
    src = Image.open(os.path.join(ROOT, 'server', 'public', 'icons', 'icon-512.png')).convert('RGB')
    sizes = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    # Fondo: el degradado del ícono sin las burbujas (ajuste lineal de color por posición)
    w, h = src.size
    px = src.load()
    pts = [(x, y, px[x, y]) for y in range(0, h, 8) for x in range(0, w, 8) if sum(px[x, y]) / 3 < 150]
    n = len(pts)
    sx = sum(p[0] for p in pts) / n
    sy = sum(p[1] for p in pts) / n
    sxx = sum((p[0] - sx) ** 2 for p in pts) / n
    syy = sum((p[1] - sy) ** 2 for p in pts) / n
    sxy = sum((p[0] - sx) * (p[1] - sy) for p in pts) / n
    det = sxx * syy - sxy * sxy or 1
    coef = []
    for c in range(3):
        mc = sum(p[2][c] for p in pts) / n
        cx = sum((p[0] - sx) * (p[2][c] - mc) for p in pts) / n
        cy = sum((p[1] - sy) * (p[2][c] - mc) for p in pts) / n
        a = (cx * syy - cy * sxy) / det
        b = (cy * sxx - cx * sxy) / det
        coef.append((mc, a, b))
    # Burbujas (blancas/verde claro) como capa transparente
    mask = Image.new('L', (w, h))
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            lum = (r + g + b) / 3
            mp[x, y] = max(0, min(255, int((lum - 150) * 255 / 60)))
    bbox = mask.getbbox()
    bubbles = src.convert('RGBA')
    bubbles.putalpha(mask)
    bubbles = bubbles.crop(bbox)
    for name, k in sizes.items():
        d = os.path.join(res, f'mipmap-{name}')
        os.makedirs(d, exist_ok=True)
        s = int(48 * k)
        legacy = src.resize((s, s), Image.LANCZOS)
        rmask = Image.new('L', (s * 4, s * 4))
        ImageDraw.Draw(rmask).rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=int(s * 4 * 0.22), fill=255)
        out = Image.new('RGBA', (s, s))
        out.paste(legacy, (0, 0), rmask.resize((s, s), Image.LANCZOS))
        out.save(os.path.join(d, 'ic_launcher.png'))
        a = int(108 * k)
        bg = Image.new('RGB', (a, a))
        bp = bg.load()
        for y in range(a):
            for x in range(a):
                X, Y = x * w / a, y * h / a
                bp[x, y] = tuple(max(0, min(255, int(mc + ca * (X - sx) + cb * (Y - sy)))) for mc, ca, cb in coef)
        bg.save(os.path.join(d, 'ic_launcher_bg.png'))
        fg = Image.new('RGBA', (a, a))
        box = int(a * 60 / 108)
        bw, bh = bubbles.size
        scale = box / max(bw, bh)
        b2 = bubbles.resize((max(1, int(bw * scale)), max(1, int(bh * scale))), Image.LANCZOS)
        fg.paste(b2, ((a - b2.size[0]) // 2, (a - b2.size[1]) // 2), b2)
        fg.save(os.path.join(d, 'ic_launcher_fg.png'))
    return res


# ---------------------------------------------------------------- APK

def build_apk(work, tools, abis, keystore, version_name, version_code, out_apk):
    res_gen = icons(work)
    compiled = os.path.join(work, 'compiled')
    shutil.rmtree(compiled, ignore_errors=True)
    os.makedirs(compiled)
    run([tools['aapt2'], 'compile', '--dir', os.path.join(HERE, 'app', 'res'), '-o', os.path.join(compiled, 'res.zip')])
    run([tools['aapt2'], 'compile', '--dir', res_gen, '-o', os.path.join(compiled, 'icons.zip')])
    gen = os.path.join(work, 'gen')
    shutil.rmtree(gen, ignore_errors=True)
    base = os.path.join(work, 'base.apk')
    run([tools['aapt2'], 'link', '-o', base, '-I', tools['android_jar'],
         '--manifest', os.path.join(HERE, 'app', 'AndroidManifest.xml'),
         '--min-sdk-version', MIN_SDK, '--target-sdk-version', TARGET_SDK,
         '--version-code', version_code, '--version-name', version_name,
         '--java', gen, '--auto-add-overlay',
         os.path.join(compiled, 'res.zip'), os.path.join(compiled, 'icons.zip')])
    classes = os.path.join(work, 'classes')
    shutil.rmtree(classes, ignore_errors=True)
    os.makedirs(classes)
    encrypted = cipher_setup(work, gen, keystore)
    sources = glob.glob(os.path.join(HERE, 'app', 'src', '**', '*.java'), recursive=True) + glob.glob(os.path.join(gen, '**', '*.java'), recursive=True)
    run(['javac', '-source', '8', '-target', '8', '-encoding', 'UTF-8', '-nowarn', '-Xlint:-options',
         '-bootclasspath', tools['android_jar'] + os.pathsep + tools['lambda_stubs'], '-d', classes] + sources)
    dex = os.path.join(work, 'dex')
    shutil.rmtree(dex, ignore_errors=True)
    os.makedirs(dex)
    class_files = glob.glob(os.path.join(classes, '**', '*.class'), recursive=True)
    if os.environ.get('MULTIWA_R8', '1') != '0':
        # R8: ofusca (renombra) y encoge el código Java para que no se entienda al desmontar el APK
        pg = os.path.join(work, 'reglas.pro')
        with open(pg, 'w') as f:
            f.write('-dontwarn **\n-dontoptimize\n-keepattributes *Annotation*\n'
                    '-keep class com.multiwa.app.MainActivity { public <init>(); }\n'
                    '-keep class com.multiwa.app.NodeService { public <init>(); }\n'
                    '-keep class com.multiwa.app.BootReceiver { public <init>(); }\n'
                    '-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }\n')
        run(['java', '-cp', tools['d8'], 'com.android.tools.r8.R8', '--release', '--min-api', MIN_SDK,
             '--pg-conf', pg, '--lib', tools['android_jar'], '--output', dex] + class_files)
    else:
        run(['java', '-cp', tools['d8'], 'com.android.tools.r8.D8', '--release', '--min-api', MIN_SDK,
             '--lib', tools['android_jar'], '--output', dex] + class_files)
    unsigned = os.path.join(work, 'unsigned.apk')
    shutil.copyfile(base, unsigned)
    with zipfile.ZipFile(unsigned, 'a', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.write(os.path.join(dex, 'classes.dex'), 'classes.dex')
        for abi in abis:
            d = os.path.join(work, 'lib', abi)
            for f in sorted(os.listdir(d)):
                z.write(os.path.join(d, f), f'lib/{abi}/{f}')
        if encrypted:
            z.write(os.path.join(work, 'assets', 'app.enc'), 'assets/app.enc', compress_type=zipfile.ZIP_STORED)
            z.write(os.path.join(work, 'assets', 'app.chk'), 'assets/app.chk')
        else:
            z.write(os.path.join(work, 'assets', 'app.zip'), 'assets/app.zip', compress_type=zipfile.ZIP_STORED)
    aligned = os.path.join(work, 'aligned.apk')
    run([tools['zipalign'], '-f', '-P', '16', '4', unsigned, aligned])
    pass_file = keystore + '.pass'
    password = os.environ.get('MULTIWA_KS_PASS') or (open(pass_file).read().strip() if os.path.exists(pass_file) else '')
    if not os.path.exists(keystore):
        os.makedirs(os.path.dirname(os.path.abspath(keystore)), exist_ok=True)
        if not password:
            password = secrets.token_urlsafe(18)
            with open(pass_file, 'w') as f:
                f.write(password + '\n')
            os.chmod(pass_file, 0o600)
        run(['keytool', '-genkeypair', '-keystore', keystore, '-alias', KS_ALIAS, '-keyalg', 'RSA', '-keysize', '2048',
             '-validity', '20000', '-storepass', password, '-keypass', password, '-dname', 'CN=MultiWA, O=MultiWA, C=MX'])
    if not password:
        sys.exit(f'Falta la contraseña de la firma: ponla en MULTIWA_KS_PASS o en {pass_file}')
    run(['java', '-jar', tools['apksigner'], 'sign', '--ks', keystore, '--ks-key-alias', KS_ALIAS,
         '--ks-pass', 'pass:' + password, '--key-pass', 'pass:' + password, '--min-sdk-version', MIN_SDK,
         '--out', out_apk, aligned])
    run(['java', '-jar', tools['apksigner'], 'verify', '--min-sdk-version', MIN_SDK, out_apk])
    log('APK listo:', out_apk, f'{os.path.getsize(out_apk) / 1048576:.1f} MB')


CRYPTO_JS = r'''
import crypto from 'node:crypto'
import fs from 'node:fs'
const ABC='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const b32enc=buf=>{let out='';for(let i=0;i<buf.length;i+=5){let v=0n;for(let j=0;j<5;j++)v=(v<<8n)|BigInt(buf[i+j]||0);let s='';for(let k=0;k<8;k++){s=ABC[Number(v&31n)]+s;v>>=5n}out+=s}return out}
const sha=m=>crypto.createHash('sha256').update(m).digest()
const hmac=(k,m)=>crypto.createHmac('sha256',k).update(m).digest()
const enc=(key,pt)=>{const iv=crypto.randomBytes(12);const c=crypto.createCipheriv('aes-256-gcm',key,iv);const ct=Buffer.concat([c.update(pt),c.final()]);return Buffer.concat([iv,ct,c.getAuthTag()])}
const M=Buffer.from(process.argv[2],'hex')
const [,, , zip, outEnc, outChk]=process.argv
const K=hmac(M,'multiwa-payload-v1')
fs.writeFileSync(outEnc,enc(K,fs.readFileSync(zip)))
fs.writeFileSync(outChk,enc(K,Buffer.from('multiwa-ok')))
'''

GENERATOR_JS = r'''const ABC='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const b32enc=buf=>{let out='';for(let i=0;i<buf.length;i+=5){let v=0n;for(let j=0;j<5;j++)v=(v<<8n)|BigInt(buf[i+j]||0);let s='';for(let k=0;k<8;k++){s=ABC[Number(v&31n)]+s;v>>=5n}out+=s}return out}
const norm=s=>[...String(s).toUpperCase()].filter(c=>ABC.includes(c)).join('')
const hex2b=h=>new Uint8Array(h.match(/../g).map(x=>parseInt(x,16)))
async function hmac(k,m){const key=await crypto.subtle.importKey('raw',k,{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(m)))}
async function sha(bytes){return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))}
function cat(a,b){const r=new Uint8Array(a.length+b.length);r.set(a);r.set(b,a.length);return r}
async function token(M,dev){
 const K=await hmac(M,'multiwa-payload-v1')
 const U=await sha(cat(new TextEncoder().encode('multiwa-unlock-v1'),new TextEncoder().encode(norm(dev))))
 const key=await crypto.subtle.importKey('raw',U,{name:'AES-GCM'},false,['encrypt'])
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,K))
 return b32enc(cat(iv,ct))
}
const M=hex2b(MASTER_HEX)
const d=document.getElementById('d'),o=document.getElementById('o'),e=document.getElementById('e'),b=document.getElementById('b')
d.oninput=async()=>{const n=norm(d.value);e.textContent='';o.textContent='';b.style.display='none'
 if(n.length===8){const t=await token(M,n);o.textContent=t.replace(/(.{4})/g,'$1 ').trim();b.style.display='block'}
 else if(n.length>8)e.textContent='El código del teléfono tiene 8 letras (ej. ABCD-EFGH)'}
b.onclick=()=>{navigator.clipboard?.writeText(norm(o.textContent)).then(()=>{b.textContent='Copiado ✓';setTimeout(()=>b.textContent='Copiar código de activación',1500)}).catch(()=>{})}'''


def cipher_setup(work, gen, keystore):
    """Cifra el servidor con una llave que NO queda en el APK. La llave maestra vive solo junto a la
    firma (cifrado.key) y dentro del generador de códigos; el APK lleva el servidor cifrado (app.enc)."""
    enabled = os.environ.get('MULTIWA_ACTIVACION', '1') != '0'
    d = os.path.join(gen, 'com', 'multiwa', 'app')
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, 'Secret.java'), 'w') as f:
        f.write('package com.multiwa.app;\nfinal class Secret {\n'
                f'    static final boolean ENABLED = {"true" if enabled else "false"};\n}}\n'.replace('}}', '}'))
    if not enabled:
        return False
    master_file = os.path.join(os.path.dirname(os.path.abspath(keystore)), 'cifrado.key')
    if not os.path.exists(master_file):
        os.makedirs(os.path.dirname(master_file), exist_ok=True)
        with open(master_file, 'w') as f:
            f.write(secrets.token_hex(32) + '\n')
        os.chmod(master_file, 0o600)
    master = open(master_file).read().strip()
    assets = os.path.join(work, 'assets')
    js = os.path.join(work, 'cipher.mjs')
    with open(js, 'w') as f:
        f.write(CRYPTO_JS)
    run(['node', js, master, os.path.join(assets, 'app.zip'),
         os.path.join(assets, 'app.enc'), os.path.join(assets, 'app.chk')])
    os.remove(os.path.join(assets, 'app.zip'))
    # Generador de códigos de activación (queda junto a la firma, NUNCA dentro del APK)
    html = GENERATOR_HTML.replace('__GEN_JS__', GENERATOR_JS.replace('MASTER_HEX', repr(master)))
    out_html = os.path.join(os.path.dirname(os.path.abspath(keystore)), 'generador.html')
    with open(out_html, 'w') as f:
        f.write(html)
    log('servidor cifrado: app.enc', os.path.getsize(os.path.join(assets, 'app.enc')) // 1048576, 'MB; generador:', out_html)
    return True


GENERATOR_HTML = '''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Activar MultiWA</title>
<style>:root{--bg:#f2f2f7;--card:#fff;--fg:#111;--mut:#8e8e93}@media(prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--fg:#fff;--mut:#98989f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;padding:24px 16px}
.c{max-width:460px;margin:0 auto;background:var(--card);border-radius:22px;padding:26px 22px;text-align:center}
h1{font-size:24px;margin:6px 0 4px}p{color:var(--mut);font-size:15px;line-height:1.4;margin:6px 0 16px}
input{width:100%;font-size:26px;text-align:center;padding:14px;border-radius:14px;border:2px solid #25D36655;background:transparent;color:var(--fg);letter-spacing:3px;text-transform:uppercase;font-family:ui-monospace,Menlo,monospace}
.out{font:700 18px ui-monospace,Menlo,monospace;color:#25D366;margin:20px 0 10px;min-height:46px;word-break:break-all;line-height:1.5}
button{background:#25D366;color:#fff;border:0;border-radius:14px;font-size:17px;font-weight:600;padding:13px 20px;width:100%;margin-top:6px}
.err{color:#ff3b30;font-size:15px;min-height:20px}</style></head><body><div class="c">
<h1>Activar MultiWA</h1><p>Escribe el código que aparece en el celular de la persona (8 letras). Te dará su código de activación, que solo sirve en ese celular.</p>
<input id="d" placeholder="ABCD-EFGH" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
<div class="out" id="o"></div><div class="err" id="e"></div>
<button id="b" style="display:none">Copiar código de activación</button>
<p style="margin-top:16px;font-size:13px">Guarda este archivo y no lo compartas: contiene la llave maestra.</p>
</div><script>__GEN_JS__</script></body></html>'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--abis', default='arm64-v8a,armeabi-v7a')
    ap.add_argument('--work', default=os.path.join(HERE, 'build'))
    ap.add_argument('--cache', default=os.path.join(HERE, 'build', 'cache'))
    ap.add_argument('--keystore', default=os.path.join(HERE, 'build', 'multiwa-firma.jks'))
    ap.add_argument('--out', default=None)
    ap.add_argument('--only', choices=['runtime', 'server', 'sdk', 'apk'], default=None)
    a = ap.parse_args()
    abis = [x.strip() for x in a.abis.split(',') if x.strip()]
    os.makedirs(a.work, exist_ok=True)
    cert = None
    node_version = ''
    for abi in abis:
        node_version, cert = build_runtime(a.cache, a.work, abi)
        build_tunnel(a.cache, a.work, abi)
    if a.only == 'runtime':
        return
    _, commit = build_server(a.work, cert)
    if a.only == 'server':
        return
    tools = sdk(a.cache)
    if a.only == 'sdk':
        return
    now = datetime.datetime.now(datetime.timezone.utc)
    version_code = int(now.timestamp()) // 60 - 29_000_000
    version_name = now.strftime('%Y.%m.%d.%H%M') + (f'-{commit}' if commit else '')
    out = a.out or os.path.join(a.work, f'MultiWA-{now.strftime("%Y%m%d")}.apk')
    build_apk(a.work, tools, abis, a.keystore, version_name, version_code, out)
    print(json.dumps({'apk': out, 'node': node_version, 'version': version_name, 'abis': abis}))


if __name__ == '__main__':
    main()

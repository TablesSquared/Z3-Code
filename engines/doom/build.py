"""Builds doom.wasm. Needs Zig as a Python package: pip install ziglang

python build.py <output file>
"""
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
sources = [str(path) for part in ("engine", "music", "web") for path in sorted((here / part).glob("*.c"))]
flags = [
    "-target", "wasm32-wasi", "-mexec-model=reactor", "-O2", "-std=gnu11", "-w",
    # [cheesecake] C from 1993: overflow and type tricks are part of it
    "-fno-strict-aliasing", "-fwrapv", "-fno-sanitize=all",
    "-DFEATURE_SOUND", "-DCMAP256", "-DDOOMGENERIC_RESX=320", "-DDOOMGENERIC_RESY=200",
    *(f"-I{here / part}" for part in ("engine", "music", "web")),
    "-Wl,-z,stack-size=1048576", "-s",
]
built = subprocess.run([sys.executable, "-m", "ziglang", "cc", *flags, *sources, "-lm", "-o", sys.argv[1]])
sys.exit(built.returncode)

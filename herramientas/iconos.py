"""Genera los iconos de la PWA: un corazón rojo sobre papel crema.

Uso: python herramientas/iconos.py   (escribe en web/iconos/)
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

PAPEL = (247, 234, 219)
ROJO = (196, 18, 47)
ESCALA = 4  # se dibuja 4 veces más grande y se reduce: bordes suaves
SALIDA = Path(__file__).resolve().parent.parent / "web" / "iconos"


def corazon(lado, proporcion):
    """Puntos del corazón clásico, centrado, ocupando `proporcion` del lado."""
    pts = []
    for i in range(720):
        t = 2 * math.pi * i / 720
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x, -y))
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    ancho = max(xs) - min(xs)
    alto = max(ys) - min(ys)
    f = lado * proporcion / max(ancho, alto)
    cx = (max(xs) + min(xs)) / 2
    cy = (max(ys) + min(ys)) / 2
    return [((x - cx) * f + lado / 2, (y - cy) * f + lado / 2) for x, y in pts]


def icono(lado, proporcion, nombre, fondo=True):
    grande = lado * ESCALA
    img = Image.new("RGBA", (grande, grande), PAPEL + (255,) if fondo else (0, 0, 0, 0))
    ImageDraw.Draw(img).polygon(corazon(grande, proporcion), fill=ROJO + (255,))
    img = img.resize((lado, lado), Image.LANCZOS)
    if fondo:
        img = img.convert("RGB")  # iOS rellena de negro la transparencia
    img.save(SALIDA / nombre, optimize=True)
    print("ok", nombre)


if __name__ == "__main__":
    SALIDA.mkdir(parents=True, exist_ok=True)
    icono(180, 0.62, "apple-touch-icon.png")
    icono(192, 0.62, "icono-192.png")
    icono(512, 0.62, "icono-512.png")
    # Maskable: Android recorta hasta un círculo del 80 %, así que el corazón va más chico.
    icono(512, 0.48, "icono-512-maskable.png")
    icono(32, 0.86, "favicon-32.png", fondo=False)

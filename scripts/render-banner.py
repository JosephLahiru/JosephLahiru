"""Render the profile banner with PyGObject, librsvg, Cairo and FFmpeg."""
import math
import subprocess
from pathlib import Path

import cairo
import gi

gi.require_version("Rsvg", "2.0")
from gi.repository import Rsvg

assets = Path(__file__).resolve().parents[1] / "res"
source = (assets / "terminal.svg").read_text()
# Match the SVG's wave keyframes and fit three complete blinks into one loop.
poses = [(0, 0), (8, 24), (19, -16), (30, 24), (41, -16), (50, 8), (56, 0), (100, 0)]
fps = 25
frames = 90


def render(index):
    phase = 100 * index / frames
    for (start, a), (end, b) in zip(poses, poses[1:]):
        if phase < end:
            ease = (1 - math.cos(math.pi * (phase - start) / (end - start))) / 2
            angle = a + (b - a) * ease
            break
    svg = source.replace('class="hand"', f'transform="rotate({angle})"')
    if index % 30 >= 15:
        svg = svg.replace('class="cursor"', 'opacity="0"')
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, 960, 216)
    viewport = Rsvg.Rectangle()
    viewport.width, viewport.height = 960, 216
    context = cairo.Context(surface)
    context.set_source_rgb(6/255, 22/255, 16/255)
    context.paint()
    Rsvg.Handle.new_from_data(svg.encode()).render_document(context, viewport)
    return bytes(surface.get_data())


subprocess.run([
    "ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgra",
    "-s", "960x216", "-r", str(fps), "-i", "pipe:0", "-filter_complex",
    "split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none",
    "-loop", "0", str(assets / "yellow-there.gif"),
], input=b"".join(render(i) for i in range(frames)), check=True)

#!/usr/bin/env python3
"""Swap an <img> of an animated loop for a looping <video> that loops.js drives.

  swap.py page.html old.webp new.mp4 poster.webp WIDTH HEIGHT

Keeps the img's alt text (as the clip's label), its class/style and loading hints dropped,
and points the poster at the still. Run once per clip; it refuses to guess if the img is missing."""
import re, sys, html
page, old, mp4, poster, w, h = sys.argv[1:7]
s = open(page, encoding="utf-8").read()
pat = re.compile(r'<img\b[^>]*\bsrc="' + re.escape(old) + r'"[^>]*>')
m = pat.findall(s)
if not m: sys.exit(f"{page}: no <img> with src={old}")
def conv(tag):
    alt = re.search(r'\balt="([^"]*)"', tag); alt = alt.group(1) if alt else ""
    style = re.search(r'\bstyle="([^"]*)"', tag)
    st = f' style="{style.group(1)}"' if style else ""
    return (f'<video data-loop muted loop playsinline preload="none"{st} poster="{poster}" width="{w}" height="{h}" '
            f'role="img" aria-label="{alt}"><source src="{mp4}" type="video/mp4"></video>')
s = pat.sub(lambda mm: conv(mm.group(0)), s)
open(page, "w", encoding="utf-8").write(s)
print(f"{page}: {len(m)} swapped ({old} -> {mp4})")

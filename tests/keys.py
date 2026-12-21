import sys
import time

from Xlib import XK, X, display
from Xlib.ext import xtest

d = display.Display()


def press(name, down=True):
    key = d.keysym_to_keycode(XK.string_to_keysym(name))
    if not key:
        raise Exception(name)
    xtest.fake_input(d, X.KeyPress if down else X.KeyRelease, key)


for arg in sys.argv[1:]:
    right_click = arg.startswith("Right+@")
    if right_click:
        arg = arg[6:]
    shift_click = arg.startswith("Shift+@")
    if shift_click:
        arg = arg[6:]
        press("Shift_L")
        d.sync()
        time.sleep(0.12)
    if arg.startswith("@"):
        x, y, *end = map(int, arg[1:].split(","))
        xtest.fake_input(d, X.MotionNotify, x=x, y=y)
        button = 3 if right_click else 1
        xtest.fake_input(d, X.ButtonPress, button)
        if end:
            ex, ey = end
            d.sync()
            time.sleep(0.13)
            for step in range(1, 13):
                xtest.fake_input(
                    d, X.MotionNotify,
                    x=x + (ex - x) * step // 12,
                    y=y + (ey - y) * step // 12,
                )
                d.sync()
                time.sleep(0.04)
        xtest.fake_input(d, X.ButtonRelease, button)
        if shift_click:
            d.sync()
            time.sleep(0.12)
            press("Shift_L", False)
    elif arg == "wheelDown":
        for _ in range(3):
            xtest.fake_input(d, X.ButtonPress, 5)
            xtest.fake_input(d, X.ButtonRelease, 5)
            d.sync()
            time.sleep(0.08)
    elif arg.startswith("#"):
        for c in arg[1:]:
            if c == ":":
                press("Shift_L")
            k = {".": "period", "/": "slash", ":": "semicolon", "-": "minus"}.get(c, c)
            press(k)
            press(k, False)
            if c == ":":
                press("Shift_L", False)
            d.sync()
            time.sleep(0.025)
    elif arg.startswith("!"):
        time.sleep(float(arg[1:]))
    else:
        for k in arg.split("+"):
            press(k)
        for k in arg.split("+")[::-1]:
            press(k, False)
    d.sync()
    time.sleep(0.2)

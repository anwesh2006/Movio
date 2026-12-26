"""Non-destructive Android UI smoke. Requires a visible, unlocked test device, adb, and the installed APK."""
import subprocess as sp, time, re, xml.etree.ElementTree as ET
PKG="io.github.anwesh2006.movio"
def adb(*args):return sp.check_output(["adb",*args],text=True)
def tree():
    adb("shell","uiautomator","dump","/sdcard/window_dump.xml")
    return ET.fromstring(adb("shell","cat","/sdcard/window_dump.xml"))
def wait_text(text,scroll=False):
    last=""
    for _ in range(12):
        try:
            root=tree()
            for n in root.iter("node"):
                lab=n.get("text","")+" "+n.get("content-desc","")
                if text.casefold() in lab.casefold(): return n
            last="; ".join(n.get("text","") for n in root.iter("node") if n.get("text"))
        except (ValueError,ET.ParseError,sp.CalledProcessError):pass
        if scroll:
            width,height=map(int,re.findall(r"(\d+)x(\d+)",adb("shell","wm","size"))[-1]);adb("shell","input","swipe",str(width//2),str(height*3//4),str(width//2),str(height//3),"350")
        time.sleep(.4)
    raise AssertionError(f"Expected {text!r}; visible: {last[:300]}")
def tap(text):
    node=wait_text(text,scroll=True); a,b,c,d=map(int,re.findall(r"\d+",node.get("bounds")))
    adb("shell","input","tap",str((a+c)//2),str((b+d)//2))
adb("shell","am","force-stop",PKG)
print(adb("shell","am","start","-W","-n",PKG+"/.MainActivity"))
wait_text("What are you in the mood for?")
tap("Interested"); wait_text("Movie Details")
adb("shell","input","keyevent","4");wait_text("What are you in the mood for?")
tap("Profile"); wait_text("Guest viewer")
tap("Letterboxd import"); wait_text("Choose your export")
adb("shell","input","keyevent","4");wait_text("Guest viewer")
print("PASS: Android launched, Discover, details, Profile, Import and system Back.")

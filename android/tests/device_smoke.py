"""Non-destructive Android UI smoke. Requires a visible, unlocked test device, adb, and the installed APK."""
import subprocess as sp, time, re, os, xml.etree.ElementTree as ET
from pathlib import Path
PKG="io.github.anwesh2006.movio"
def adb(*args):return sp.check_output(["adb",*args],text=True)
def tree():
    adb("shell","uiautomator","dump","/sdcard/window_dump.xml")
    return ET.fromstring(adb("shell","cat","/sdcard/window_dump.xml"))
def photo(name):
    out=os.environ.get("MOVIO_NATIVE_SCREENSHOTS")
    if not out:return
    p=Path(out);p.mkdir(parents=True,exist_ok=True)
    (p/(name+".png")).write_bytes(sp.check_output(["adb","exec-out","screencap","-p"]))
def labels(n):
    return [n.get(k,"").strip().casefold() for k in ("text","content-desc")]
def bounds(n):
    return tuple(map(int,re.findall(r"\d+",n.get("bounds",""))))
def candidates(root,text):
    t=text.casefold()
    nodes=[n for n in root.iter("node") if len(bounds(n))==4]
    return ([n for n in nodes if t in labels(n)] or [n for n in nodes if any(t in label for label in labels(n))])
def wait_text(text):
    last=""
    for _ in range(12):
        try:
            root=tree();found=candidates(root,text)
            if found:return found[-1]
            last="; ".join(n.get("text","") for n in root.iter("node") if n.get("text"))
        except (ValueError,ET.ParseError,sp.CalledProcessError):pass
        time.sleep(.4)
    raise AssertionError(f"Expected {text!r}; visible: {last[:300]}")
def tap(text):
    width,height=map(int,re.findall(r"(\d+)x(\d+)",adb("shell","wm","size"))[-1])
    is_nav=text in ("Profile","Discover","My Movies","Search")
    for _ in range(12):
        root=tree();nodes=candidates(root,text)
        # WebView can report a button below a fixed footer as visible. Only tap rows
        # whose center is actually on-screen and clear of the sticky bottom bar.
        navtops=[bounds(n)[1] for n in candidates(root,"Main navigation")]
        if not navtops:navtops=[bounds(n)[1] for n in candidates(root,"My Movies") if bounds(n)[1]>height*.65]
        cutoff=min(navtops or [int(height*.86)])-18
        for n in reversed(nodes):
            a,b,c,d=bounds(n);x=(a+c)//2;y=(b+d)//2
            if x>0 and y>55 and c>a+1 and d>b+1 and (is_nav or d<cutoff):
                print(f"tap {text}: control={(a,b,c,d)} center={(x,y)} navTop={cutoff+18}",flush=True)
                adb("shell","input","tap",str(x),str(y));time.sleep(.35);return
        print(f"scroll to {text}: bounds={[bounds(n) for n in nodes]}, navTop={cutoff+18}",flush=True)
        adb("shell","input","swipe",str(width//2),str(min(int(height*.76),cutoff-45)),str(width//2),str(height//3),"420")
        time.sleep(.35)
    raise AssertionError(f"Cannot tap visible control: {text}")
adb("shell","am","force-stop",PKG)
print(adb("shell","am","start","-W","-n",PKG+"/.MainActivity"))
wait_text("What are you in the mood for?");photo("01-discover")
tap("Interested"); wait_text("Movie Details");photo("02-details")
tap("Save to Watchlist"); wait_text("Saved to watchlist")
adb("shell","input","keyevent","4");wait_text("What are you in the mood for?")
tap("My Movies"); tap("Watchlist (1)"); wait_text("Watchlist (1)");photo("03-library")
tap("Search");wait_text("45 films in the starter catalog");photo("04-search")
tap("Profile"); wait_text("Guest viewer");photo("05-profile")
tap("Letterboxd import"); wait_text("Choose your export");photo("06-import")
def check_picker_and_cancel():
    for _ in range(20):
        window=adb("shell","dumpsys","window")
        focus=next((line for line in window.splitlines() if "mCurrentFocus=" in line),"")
        if "documentsui" in focus.casefold():break
        time.sleep(.4)
    else:raise AssertionError("Android Files did not open: "+focus[:220])
    adb("shell","input","keyevent","4")
tap("Browse files"); check_picker_and_cancel(); wait_text("Choose your export")
adb("shell","input","keyevent","4");wait_text("Guest viewer")
tap("Export my data"); check_picker_and_cancel();wait_text("Guest viewer")
print("PASS: Android installed and cold-launched; Interested, save to watchlist, library, profile, import/export document pickers and system Back.")

# Web discovery and local previews

Discover displays one film at a time. Swipe up, use the mouse wheel, focus the
film and press Down, or press **Next**. Swipe down or use **Undo** to restore
a recent film. The panel behind the swipe is the actual forecast next pick
after a pass, not an unrelated placeholder. Tune (top-right) opens the mood
and filter controls. The right rail contains save, movie details and next.
On desktop, why-this and the next movie appear alongside the portrait stage.

A verified official trailer is a direct **Official trailer ↗** link on the
card and the details screen. It opens the original YouTube page; Movio
does not assume the metadata license covers rebroadcasting a trailer or its
soundtrack. No YouTube iframe, external script, downloaded trailer, extracted
audio or derivative clip is included. Without an eligible clip, show the
real movie poster, or an honest title fallback if no art exists.

For a file you supplied and have permission to use, open Movie Details →
**Your own preview clip**, choose an MP4/WebM/MOV/Ogg, then **View in feed**.
The original proportions are preserved. Only the active card may play:
muted by default, explicit sound/play controls, pause when hidden, stop and
dispose media on swipe/navigation, optional play rather than autoplay for
reduced motion or data saver. Browser codec/autoplay policy can still require
a tap or an alternative encoding. Local object URLs have a 50 MB per-clip,
five-clip cap and never upload, persist or cross devices. Closing the tab
forgets them. Removing the file revokes its URL.

The diary rating uses an accessible half-star range control: far left means
unrated; otherwise choose 0.5–5 stars. Drag to see the live numeric value
grow and shrink with the rating. Release to spring-settle the number and
thumb. Arrow keys step by a half star. Save the diary to persist the choice.

Browser suites: `tests/browser_smoke.py`, `tests/motion_artwork_smoke.py`,
`tests/reference_layout_smoke.py` and `tests/reel_playback_smoke.py`. Set
`MOVIO_TEST_BINARY` to a Go binary built from these sources and
`CHROMIUM_EXECUTABLE` to a Chromium executable. The playback test uses FFmpeg
to generate an original silent local clip. No copyrighted trailer is exercised.

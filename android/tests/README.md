# Device checks for the test pilot

1. Launch Movio in airplane mode; Discover displays a real film from the 45-film catalog. Pass changes it, Undo restores it.
2. Pick Interested, save the film to Watchlist, press Android Back and open My Movies → Watchlist. Force stop/reopen and verify the saved film remains.
3. In Profile → Letterboxd import select a copy of ratings.csv from Android Files. Preview and confirm, then check the rating. Repeat with a ZIP containing the same CSV and check duplicates are handled. Cancel the picker and verify no import occurs. Use sample records only.
4. Use Profile → Export local data. Pick a save location; verify the JSON has the test records. Cancel on another attempt and verify there is no success message.
5. From Import, tap the Letterboxd help link; the device's browser should open the official HTTPS export page. Back returns to Movio. From Import press Back to return to Profile, then Discover; root Back closes the app.
6. Test with font scaling, small screen and rotation. Clearing app storage or uninstalling is destructive, so only try this with synthetic data.

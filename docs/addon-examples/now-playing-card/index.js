(async function () {
  await genesis.ui.registerPage({
    id: "main",
    title: "Now Playing Card",
    icon: "music",
    file: "page.html"
  });

  await genesis.ui.registerPlayerBarButton({
    id: "copy-track",
    title: "Copy current track",
    icon: "copy"
  });

  await genesis.ui.registerContextMenuItem({
    id: "pin-note",
    label: "Save to Now Playing Card notes",
    icon: "star"
  });

  await genesis.ui.registerNowPlayingWidget({
    id: "card",
    title: "Track Card",
    icon: "info",
    file: "panel.html",
    height: 260
  });

  genesis.on("ui:action", async function (ev) {
    if (ev.kind === "playerBar" && ev.id === "copy-track") {
      var st = await genesis.player.getState();
      if (!st.hasTrack) {
        await genesis.ui.toast("Nothing is playing right now", "warning");
        return;
      }
      var text = st.summary.artist + " — " + st.summary.title;
      await genesis.clipboard.writeText(text);
      await genesis.ui.toast("Copied: " + text, "success");
    }

    if (ev.kind === "contextMenu" && ev.id === "pin-note" && ev.track) {
      var notes = (await genesis.storage.get("notes", [])) || [];
      notes.unshift({
        id: ev.track.id,
        title: ev.track.title,
        artist: ev.track.artist,
        savedAt: Date.now()
      });
      await genesis.storage.set("notes", notes.slice(0, 20));
      genesis.messaging.send({ type: "notes:updated" });
      await genesis.ui.toast("Saved \"" + ev.track.title + "\" to notes", "success");
    }
  });

  genesis.on("track:change", async function (ev) {
    var toastOnChange = await genesis.settings.get("toastOnChange", false);
    if (toastOnChange && ev.track) {
      await genesis.ui.toast(ev.track.artist + " — " + ev.track.title, "info");
    }
  });
})();

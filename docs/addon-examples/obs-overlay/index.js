(async function () {
  var SERVER_ID = "obs";
  var serverUrl = "";

  async function buildSnapshot() {
    var st = await genesis.player.getState();
    return {
      hasTrack: st.hasTrack,
      isPlaying: st.isPlaying,
      title: st.summary ? st.summary.title : "",
      artist: st.summary ? st.summary.artist : "",
      album: st.summary ? st.summary.album : "",
      coverUrl: st.coverUrl || null,
      positionSec: st.positionSec || 0,
      durationSec: st.durationSec || 0
    };
  }

  async function pushState(publishEvent) {
    var snap = await buildSnapshot();
    await genesis.server.setState(SERVER_ID, "/state", snap);
    if (publishEvent) {
      await genesis.server.publish(SERVER_ID, "track", snap);
    }
  }

  try {
    var info = await genesis.server.start({
      id: SERVER_ID,
      port: 18765,
      staticDir: "public"
    });
    serverUrl = info.url;
    console.log("OBS overlay listening at", serverUrl);
    await pushState(false);
  } catch (err) {
    console.error("Failed to start OBS overlay server:", err);
  }

  await genesis.ui.registerPlayerBarButton({
    id: "copy-obs-url",
    title: "Copy OBS Overlay URL",
    icon: "globe"
  });

  genesis.on("track:change", async function () {
    await pushState(true);
    var snap = await buildSnapshot();
    if (snap.hasTrack) {
      await genesis.hud.open({
        id: "now-playing",
        file: "hud.html",
        width: 340,
        height: 84,
        position: "top-right",
        interactive: false,
        autoHideMs: 3200,
        data: snap
      });
    }
  });

  genesis.on("playback:state", function () {
    void pushState(true);
  });

  genesis.on("ui:action", async function (ev) {
    if (ev.kind === "playerBar" && ev.id === "copy-obs-url") {
      if (!serverUrl) {
        await genesis.ui.toast("OBS server is not running", "error");
        return;
      }
      await genesis.clipboard.writeText(serverUrl);
      await genesis.ui.toast("Copied OBS URL: " + serverUrl, "success");
    }
  });
})();

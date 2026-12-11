// The sky's warm-up (home.js starts it, as a worker): draws the sky once where
// nobody sees it, so the page doesn't freeze while its shaders compile. See
// warmScene in site/scene/scene.ts.
onmessage = async ({ data }) => {
  try {
    const { warmScene } = await import(`./scene.js${location.search}`);
    await warmScene(new OffscreenCanvas(data.width, data.height), data);
  } catch {}
  postMessage('done');
};

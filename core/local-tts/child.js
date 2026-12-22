'use strict';
// Ayrı süreç: ses üretimi işlemciyi yoğun kullanır; ana pencere donmasın diye burada çalışır. İstekler sırayla işlenir.
const { createEngine } = require('./engine');
let eng = null, chain = Promise.resolve();
process.on('disconnect', () => process.exit(0));
process.on('message', (m) => {
  chain = chain.then(async () => {
    try {
      if (!eng) {
        const threads = Math.max(1, Math.min(6, Math.floor(require('os').cpus().length / 2)));
        eng = await createEngine({ dir: m.dir, ort: require(process.env.SEMINER_ORT || 'onnxruntime-node'), threads });
      }
      process.send({ id: m.id, wav: await eng.speak(m.text, m.voice, m.opts) });
    } catch (e) { process.send({ id: m.id, error: String((e && e.message) || e).slice(0, 300) }); }
  });
});

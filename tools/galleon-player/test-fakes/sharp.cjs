'use strict';
module.exports = () => {
  let width = 1, height = 1, png = false;
  const chain = {
    resize(w, h) { width = w; height = h; return chain; }, removeAlpha: () => chain, raw: () => chain,
    png() { png = true; return chain; }, toBuffer: async () => png ? Buffer.from('png') : Buffer.alloc(width * height * 3),
  };
  return chain;
};

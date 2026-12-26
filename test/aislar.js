// Las pruebas no tocan el portapapeles ni las carpetas de quien las ejecuta.
const { app, clipboard } = require('electron');
const fs = require('fs'); const path = require('path');
module.exports = function aislar(dir) {
  let texto = '';
  clipboard.readText = () => texto; clipboard.writeText = (t) => { texto = String(t); };
  for (const c of ['downloads', 'documents']) { const d = path.join(dir, c); fs.mkdirSync(d, { recursive: true }); app.setPath(c, d); }
};

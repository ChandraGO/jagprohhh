const app = require('./backend/index.js');

if (require.main === module) {
  const http = require('http');
  const port = Number(process.env.PORT || 3000);
  http.createServer(app).listen(port, () => {
    console.log('Server running on port ' + port);
  });
}

module.exports = app;

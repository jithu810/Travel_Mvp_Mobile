// Extends app.json. The Firebase file is never committed (the repository is public): EAS provides its path
// through the GOOGLE_SERVICES_JSON file variable; a local ./google-services.json is used only if it exists.
/* global __dirname */
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON
    || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : null);
  return file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
};

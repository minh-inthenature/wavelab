const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('wavelabDesktop', {
  platform: process.platform,
  isDesktop: true,
});

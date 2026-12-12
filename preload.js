const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('acessoRemotoBR', { platform: process.platform, arch: process.arch });

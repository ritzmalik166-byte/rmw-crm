// UI version flag: 1 = legacy screens, 2 = the 2.0 screens, 3 = the 2.0 screens with the 3.0 theme and
// live features. Plain module so the server layout can inline the boot script.
export const UI_KEY = 'crm:uiVersion';
export const LATEST_UI = 3;
// Before first paint: v1 colours for 1.0, the 3.0 theme for 3.0, nothing for 2.0.
export const UI_BOOT_SCRIPT = `try{var v=localStorage.getItem('${UI_KEY}');if(v==='3')document.documentElement.dataset.ui='v3';else if(v!=='2')document.documentElement.dataset.ui='v1'}catch(e){document.documentElement.dataset.ui='v1'}`;

/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* About dialog: opened from the brand, shows the licence notices (Apache-2.0), links the running version's source and how to support FluoForge. */
async function runAboutRegressions() {
  const checks=[];
  const assert=(name,ok)=>{if(!ok)throw new Error(name);checks.push(name);};
  // A real click gives the page focus first; the test runs in an iframe, so focus it explicitly (Firefox needs this).
  window.focus();
  const version=MFC.getAppVersion();
  const brand=document.getElementById('brand-about');
  assert('The brand is a keyboard-focusable button',brand&&brand.tagName==='BUTTON');
  assert('The top bar shows the running version',document.getElementById('app-version').textContent==='v'+version);

  brand.click();
  const dialog=document.querySelector('.about-backdrop [role="dialog"]');
  assert('Clicking the brand opens the About dialog',!!dialog&&dialog.getAttribute('aria-modal')==='true');
  assert('The dialog shows the version',dialog.querySelector('#about-version').textContent==='v'+version);
  assert('The dialog shows the copyright line',/Copyright \(C\) 2026 Remy Bonnavion/.test(dialog.textContent));
  const licence=[...dialog.querySelectorAll('a')].find(a=>/^Apache License 2\.0$/.test(a.textContent));
  assert('The licence line links to the LICENSE',!!licence&&licence.getAttribute('href')==='LICENSE');
  const source=dialog.querySelector('#about-source');
  assert('The source link points to the tag of the running version',
    source.href==='https://github.com/remybonnav/FluoForge/tree/v'+version&&source.href.includes(version));
  const hrefs=[...dialog.querySelectorAll('a')].map(a=>a.getAttribute('href'));
  assert('The third-party notices are linked, and no commercial licence any more',hrefs.includes('THIRD-PARTY-NOTICES.md')&&!hrefs.includes('COMMERCIAL-LICENSE.md')&&!/AGPL|Affero|commercial licen/i.test(dialog.textContent));
  const support=dialog.querySelector('#about-support');
  assert('The Support FluoForge link leads to the README section, in a new tab, with a title',!!support&&support.getAttribute('href')==='https://github.com/remybonnav/FluoForge#support-fluoforge'&&support.target==='_blank'&&/noopener/.test(support.rel)&&!!support.title);
  assert('The Close button has focus when the dialog opens',document.activeElement===dialog.querySelector('#about-close'));

  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));
  assert('Tab from the last control wraps to the first link',document.activeElement===dialog.querySelector('a'));
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert('Escape closes the dialog',!document.querySelector('.about-backdrop'));
  assert('Focus returns to the brand after closing',document.activeElement===brand);

  brand.click();
  document.getElementById('about-close').click();
  assert('The Close button closes the dialog',!document.querySelector('.about-backdrop'));
  return checks;
}

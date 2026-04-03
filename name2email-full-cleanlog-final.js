
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const createCsvWriter = require('csv-writer').createArrayCsvWriter;

const INPUT_FILE = process.env.NAME2EMAIL_INPUT || 'Input.csv';
const OUTPUT_FILE = process.env.NAME2EMAIL_OUTPUT || 'Output_With_Emails.csv';
const browserURL = 'http://localhost:9222';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getRandomDelay(min = 1000, max = 2000) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Чи ще йде підстановка пошти: класи Name2Email; [role="progressbar"]; малий svg з дугою
 * (stroke-dasharray) одразу під «Кому» у діалозі листа.
 */
async function isName2EmailSpinnerVisible(page) {
  return page.evaluate(() => {
    function isVisible(el) {
      if (!el || !el.getBoundingClientRect) return false;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
      if (Number.parseFloat(st.opacity || '1') === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 2 && r.height >= 2;
    }

    const exactSelectors = [
      'div.nametoemail-spinner',
      '.nametoemail-spinner',
      '[class*="nametoemail-spinner"]',
      '[class*="name2email-spinner"]',
    ];
    for (const sel of exactSelectors) {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) return true;
    }

    const roots = document.querySelectorAll(
      '[class*="nametoemail"], [class*="name2email"], [class*="Name2Email"]'
    );
    for (const el of roots) {
      const c = String(el.className || '');
      // Лише явні ознаки спінера/лоадера; без progress/pending/wait/loading — їх повно в Gmail.
      if (!/(spinner|spinn|loader|-loading\b|is-loading|_loading\b)/i.test(c)) continue;
      if (isVisible(el)) return true;
    }

    // Синя дуга Material біля «Кому» (як на скріні) — часто [role="progressbar"], без nametoemail у class.
    let toEl = null;
    for (const sel of [
      'input[aria-label*="Кому"]',
      'input[aria-label*="To"]',
      'textarea[aria-label*="To"]',
      'input[name="to"]',
    ]) {
      const cand = document.querySelector(sel);
      if (cand && cand.getBoundingClientRect().width > 0) {
        toEl = cand;
        break;
      }
    }
    if (toEl) {
      const root =
        toEl.closest('[role="dialog"]') ||
        toEl.closest('[data-compose-id]') ||
        toEl.closest('form') ||
        document.body;
      const tr = toEl.getBoundingClientRect();
      for (const bar of root.querySelectorAll('[role="progressbar"]')) {
        if (!isVisible(bar)) continue;
        const br = bar.getBoundingClientRect();
        if (br.top < tr.top - 4) continue;
        if (br.top > tr.bottom + 140) continue;
        return true;
      }

      // Та сама синя дуга без role="progressbar": малий svg з circle/path і stroke-dasharray.
      for (const svg of root.querySelectorAll('svg')) {
        if (!isVisible(svg)) continue;
        const sr = svg.getBoundingClientRect();
        if (sr.width < 14 || sr.width > 56 || sr.height < 14 || sr.height > 56) continue;
        if (sr.top < tr.bottom - 6) continue;
        if (sr.top > tr.bottom + 140) continue;
        const arc =
          svg.querySelector('circle[stroke-dasharray]') ||
          svg.querySelector('path[stroke-dasharray]');
        if (arc && arc.getAttribute('stroke')) return true;
      }
    }

    return false;
  });
}

const results = [];

const saveResults = async () => {
  const writer = createCsvWriter({
    path: OUTPUT_FILE,
    header: false
  });
  await writer.writeRecords(results);
  console.log("💾 Results saved!");
};

process.on('SIGINT', async () => {
  console.log("🛑 Interrupted! Saving progress...");
  await saveResults();
  process.exit();
});

(async () => {
  const fileContent = fs.readFileSync(INPUT_FILE, 'utf-8');
  const lines = fileContent.split('\n').filter(Boolean);
  const queries = lines.map(line => line.split(',')[1]);

  if (fs.existsSync(OUTPUT_FILE)) {
    const existing = fs.readFileSync(OUTPUT_FILE, 'utf-8').split('\n').filter(Boolean);
    for (const line of existing) {
      const parts = line.split(',');
      if (parts.length >= 2) results.push([parts[0], parts[1]]);
    }
  }

  const processedQueries = new Set(results.map(r => r[1]));
  const remainingQueries = queries.filter(q => !processedQueries.has(q));

  console.log(`🌐 Connecting to Chrome at ${browserURL}`);
  const browser = await puppeteer.connect({ browserURL });
  let pages = await browser.pages();

  let page = pages.find(p => p.url().includes('mail.google.com'));
  if (!page) {
    console.log('📬 Gmail not open — opening it now...');
    page = await browser.newPage();
    await page.goto('https://mail.google.com');
    await page.waitForSelector('div.T-I.T-I-KE.L3', { timeout: 60000 });
  }

  await page.waitForSelector('div.T-I.T-I-KE.L3', { visible: true });
  await page.click('div.T-I.T-I-KE.L3');
  await page.waitForSelector('input[aria-label*="Кому"]', { visible: true, timeout: 10000 });

  for (let i = results.length; i < queries.length; i++) {
    const query = queries[i];
    console.log(`🔢 Processing row ${i + 1}/${queries.length}: ${query}`);

    try {
      const toField = await page.$('input[aria-label*="Кому"]');
      if (!toField) {
        console.log("❌ Input field not found — skipping");
        results.push(["", query]);
        continue;
      }

      await toField.click({ clickCount: 3 });
      await page.keyboard.down('Control');
      await page.keyboard.press('A');
      await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      await sleep(300);

      await toField.click();
      await page.evaluate(el => el.focus(), toField);
      await sleep(200);

      console.log(`⌨️ Typing: ${query}`);
      await toField.type(query, { delay: 50 });

      const spaceIndex = query.indexOf(' ');
      if (spaceIndex !== -1) {
        await page.keyboard.press('Home');
        for (let j = 0; j <= spaceIndex; j++) {
          await page.keyboard.press('ArrowRight');
        }
        await page.keyboard.press('Backspace');
        await page.keyboard.press(' ');
        console.log("🔁 Space reset (AFTER the space)");
      }

      let foundEmail = '';
      const pollingInterval = 200;
      // Поки крутиться спінер — не завершуємо рядок за «not found» (текст може з’явитись раніше за кінець завантаження).
      const maxTries = Math.ceil(45000 / pollingInterval);
      // Скільки кроків поспіль: немає спінера + є «not found» — тоді вважаємо, що пошти немає (захист від миготіння).
      const stableNotFoundNeed = 4;

      const pageShowsNotFound = () =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll('div')).some(
            el => el.innerText && el.innerText.includes('Emails were not found.')
          )
        );

      let stableNotFound = 0;
      for (let t = 0; t < maxTries; t++) {
        try {
          const pill = await page.$('div.M9 span[email]');
          if (pill) {
            const email = await page.evaluate(el => el.getAttribute('email'), pill);
            foundEmail = email;
            console.log(`✅ Email found: ${email}`);
            break;
          }

          const spinnerVisible = await isName2EmailSpinnerVisible(page);
          if (spinnerVisible) {
            stableNotFound = 0;
            await sleep(pollingInterval);
            continue;
          }

          if (await pageShowsNotFound()) {
            stableNotFound += 1;
            if (stableNotFound >= stableNotFoundNeed) {
              console.log("⛔ Спінера немає, «not found» стабільно — пошти немає.");
              break;
            }
          } else {
            stableNotFound = 0;
          }
        } catch (innerErr) {
          console.log(`❌ Inner polling error: ${innerErr.message}`);
        }

        await sleep(pollingInterval);
      }

      if (!foundEmail) {
        const finalPill = await page.$('div.M9 span[email]');
        if (finalPill) {
          const email = await page.evaluate(el => el.getAttribute('email'), finalPill);
          foundEmail = email;
          console.log(`✅ Email found: ${email}`);
        }
      }

      results.push([foundEmail, query]);

    } catch (error) {
      console.log(`❌ Error for ${query}: ${error.message}`);
      results.push(["", query]);
    }

    if ((i + 1) % 10 === 0 || i === queries.length - 1) {
      await saveResults();
    }

    await sleep(getRandomDelay());
  }

  await saveResults();
  console.log(`✅ Done! Results saved to: ${OUTPUT_FILE}`);
})();

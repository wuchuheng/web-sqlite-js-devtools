const assert = require("node:assert/strict");

// Capture inside the panel so short transitions cannot finish between CDP polls.
function observe() {
  const events = [];
  function record({ target, propertyName }) {
    if (propertyName !== "opacity" || !target.matches(".db-row-motion")) {
      return;
    }
    const area =
      target.closest(".db-list")
      && target.querySelector(".db-branch a[title=motion-check]")
        ? "tree"
        : target.closest(".db-choices")
            && target.querySelector(".db-choice strong[title=motion-check]")
          ? "chooser"
          : null;
    if (!area) {
      return;
    }
    const hidden =
      target.inert && target.getAttribute("aria-hidden") === "true";
    const resizing = target
      .getAnimations()
      .some((anim) => anim.transitionProperty === "grid-template-rows");
    events.push([area, hidden, resizing]);
  }
  document.addEventListener("transitionstart", record, true);
  window.motionProbe = {
    events,
    stop: () => document.removeEventListener("transitionstart", record, true),
  };
}

module.exports = async ({ page, panel, click, waitLabel, cdp }) => {
  await click(".db-tree-title a", "Databases");
  const bench =
    "location.hash==='#/openedDB' && !!document.querySelector('.db-list .db-branch a[title=bench]') && !!document.querySelector('.db-choices .db-choice strong[title=bench]')";
  const tree = ".db-list .db-branch a[title=motion-check]";
  const chooser = ".db-choices .db-choice strong[title=motion-check]";
  const open = () =>
    page.evaluate(async () => {
      await window.openDB("motion-check");
    });
  const close = () =>
    page.evaluate(() => window.sqlite["motion-check"].close());
  await waitLabel("bench in both lists", bench);
  const url = await panel("location.href.split('#')[0]");
  const { targetId } = (await cdp.send("Target.getTargets")).targetInfos.find(
    (t) => t.url.split("#")[0] === url,
  );
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId,
    flatten: false,
  });
  const media = async (id, value) => {
    const features = value ? [{ name: "prefers-reduced-motion", value }] : [];
    await cdp.send("Target.sendMessageToTarget", {
      sessionId,
      message: JSON.stringify({
        id,
        method: "Emulation.setEmulatedMedia",
        params: { features },
      }),
    });
    if (value) {
      await waitLabel(
        value,
        `matchMedia('(prefers-reduced-motion: ${value})').matches`,
      );
    }
  };
  const paint =
    "new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))";
  await panel("(" + observe + ")()");
  try {
    for (const reduced of [false, true]) {
      await media(reduced ? 2 : 1, reduced ? "reduce" : "no-preference");
      await panel("motionProbe.events.length=0");
      await open();
      await waitLabel(
        "second database in both lists",
        `!!document.querySelector('${tree}') && !!document.querySelector('${chooser}')`,
      );
      await panel(paint);
      if (!reduced) {
        await waitLabel(
          "both rows entered",
          "motionProbe.events.length>=2 && !document.getAnimations().some(a=>a.transitionProperty==='opacity' && a.effect.target.matches('.db-row-motion') && a.playState==='running')",
        );
      }
      await close();
      await waitLabel(
        "removed from both lists",
        `!document.querySelector('${tree},${chooser}')`,
      );
      await panel(paint);
      assert.equal(await panel(bench), true);
      const expected = ["tree", "chooser"].flatMap((area) => [
        [area, false, true],
        [area, true, true],
      ]);
      assert.deepEqual(
        await panel("motionProbe.events.sort()"),
        reduced ? [] : expected.sort(),
      );
    }
    await click(".db-branch button", "Collapse bench");
    await waitLabel(
      "collapsed bench",
      "!!document.querySelector('.db-branch button[aria-expanded=false]') && !document.querySelector('aside [title=events]')",
    );
    const selectBench = async (selector, label) => {
      const probe = await page.evaluateHandle(() => {
        const reads = [];
        const stop = window.sqlite.bench.onLog(({ data }) => {
          if (data?.sql) {
            reads.push(data.sql);
          }
        });
        return () => {
          stop();
          return reads;
        };
      });
      await click(selector, label);
      await waitLabel(
        "selected bench expands with counts",
        "document.querySelector('.db-masthead strong')?.title==='bench' && !!document.querySelector('.db-branch[aria-current=true] button[aria-expanded=true]') && !!document.querySelector('aside [title=events] code')",
      );
      const sql = await probe.evaluate((finish) => finish());
      await probe.dispose();
      for (const part of [
        "FROM main.sqlite_schema",
        "count(*) AS n FROM main.",
        "sqlite_version()",
      ]) {
        assert.equal(sql.filter((s) => s.includes(part)).length, 1, part);
      }
    };
    await selectBench(".db-branch a", "bench");
    await click(".db-tree-title a", "Databases");
    await waitLabel(
      "back to the chooser",
      `${bench} && !!document.querySelector('aside [title=events] code')`,
    );
    await media(3, "no-preference");
    await selectBench(".db-choices a", "Open database bench");
    const selected = await panel("location.hash");
    await open();
    await waitLabel(
      "active sibling appears",
      `!!document.querySelector('${tree}')`,
    );
    assert.equal(await panel("location.hash"), selected);
    await close();
    await waitLabel(
      "active sibling disappears",
      `!document.querySelector('${tree}')`,
    );
    assert.equal(await panel("location.hash"), selected);
    await click(".db-tree-title a", "Databases");
    await waitLabel("return to both lists", bench);
    await waitLabel(
      "chooser settled",
      "!document.querySelector('.db-choices .db-row-motion').getAnimations().length",
    );
    // Hold the last exit at its midpoint and reopen the same name before it ends.
    await panel(`document.querySelectorAll('.db-row-motion').forEach(row => {
      row.addEventListener('transitionrun', () => {
        for (const animation of row.getAnimations()) {
          animation.pause();
          animation.currentTime = animation.effect.getTiming().duration / 2;
        }
      }, {once: true});
    })`);
    await page.evaluate(() => window.sqlite.bench.close());
    await waitLabel(
      "both exits are inert and partially collapsed",
      `document.querySelector('.db-welcome h1').textContent === 'No open databases'
        && document.querySelector('.db-tree-title span').textContent === '0'
        && Array.from(document.querySelectorAll('.db-row-motion[inert]')).filter(row =>
          row.offsetHeight > 0 && row.offsetHeight < row.firstElementChild.scrollHeight
          && Number(getComputedStyle(row).opacity) < 1).length === 2`,
    );
    await page.evaluate(async () => {
      await window.openDB("bench");
    });
    await waitLabel(
      "same-name replacement has a different instance",
      `document.querySelectorAll('.db-row-motion:not([inert])').length === 2
      && new Set(Array.from(document.querySelectorAll('.db-choices a'),a=>a.href)).size===2`,
    );
    await media(4, "reduce");
    await waitLabel(
      "canceled exits are removed without dropping the replacement",
      `document.querySelectorAll('.db-row-motion').length === 2 && ${bench}`,
    );
  } finally {
    await panel("motionProbe.stop();delete window.motionProbe");
    await media(5);
    await cdp.send("Target.detachFromTarget", { sessionId });
  }
};

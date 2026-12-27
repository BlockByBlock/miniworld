// Interactive 4-column SVG Skill Tree modal controller.
// Renders purely from buildSkillTreeView() when the modal is open and mutated
// by user clicks/keys — never called inside the 60fps animation loop.

import { OATH_ICONS, SIGNATURE_ICONS, SKILL_NODE_ICONS } from './hud-fx.js';
import {
  cloneAllocation,
  decrementNode,
  emptyAllocation,
  exportSkillBuild,
  importSkillBuild,
  incrementNode,
  presetAllocation,
  refundDormantNodes,
  switchOathStaging,
} from './game/skill-tree.js';
import { BRANCH_VIEWBOX, buildSkillTreeView } from './skill-tree-view.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

export function createSkillTreeUi({
  root,
  worldData,
  classTree,
  getContext,
  onApply,
  onToggleDifficulty,
  onSaveLoadout,
  onDeleteLoadout,
  onClose,
  onPlaySfx,
  onToast,
}) {
  let staged = null;
  let selectedNodeId = null;
  let activeMobileBranch = 'vanguard';
  let subPanel = null; // null | 'loadouts' | 'share'
  let shareError = '';
  let loadoutError = '';
  let importDraft = '';
  let loadoutNameDraft = '';
  let lastSwitchedOath = null;

  function open() {
    const ctx = getContext();
    staged = cloneAllocation(ctx.committedAllocation);
    activeMobileBranch = staged.oath || 'vanguard';
    subPanel = null;
    shareError = '';
    loadoutError = '';
    lastSwitchedOath = null;
    if (!selectedNodeId) {
      selectedNodeId = classTree.nodes.find((n) => n.branch === staged.oath)?.id ?? classTree.nodes[0]?.id ?? null;
    }
    render();
    const closeBtn = root.querySelector('[data-st-action="close"]');
    closeBtn?.focus({ preventScroll: true });
  }

  function refresh() {
    if (!staged) return;
    render();
  }

  function closeSubPanelOrModal() {
    if (subPanel) {
      subPanel = null;
      shareError = '';
      loadoutError = '';
      render();
      return;
    }
    onClose();
  }

  function handleNodeIncrement(nodeId, optionId = null) {
    const ctx = getContext();
    if (!ctx.canEdit) {
      onToast?.(ctx.lockReason || 'Cannot change skills right now.', 1600);
      return;
    }
    const beforeRank = staged.ranks?.[nodeId] ?? 0;
    const beforeChoice = staged.choices?.[nodeId] ?? null;
    const next = incrementNode(classTree, staged, nodeId, optionId);
    const afterRank = next.ranks?.[nodeId] ?? 0;
    const afterChoice = next.choices?.[nodeId] ?? null;
    selectedNodeId = nodeId;
    if (afterRank !== beforeRank || afterChoice !== beforeChoice) {
      staged = next;
      const def = classTree.nodes.find((n) => n.id === nodeId);
      onPlaySfx?.(def?.shape === 'keystone' ? 'skill-keystone' : 'skill-allocate');
    }
    render();
  }

  function handleNodeDecrement(nodeId) {
    const ctx = getContext();
    if (!ctx.canEdit) {
      onToast?.(ctx.lockReason || 'Cannot change skills right now.', 1600);
      return;
    }
    const beforeRank = staged.ranks?.[nodeId] ?? 0;
    if (beforeRank <= 0) return;
    staged = decrementNode(classTree, staged, nodeId);
    selectedNodeId = nodeId;
    onPlaySfx?.('skill-respec');
    render();
  }

  function handleSwitchOath(oathId) {
    const ctx = getContext();
    if (!ctx.canEdit) {
      onToast?.(ctx.lockReason || 'Cannot change Oath right now.', 1600);
      return;
    }
    if (staged.oath === oathId) return;
    staged = switchOathStaging(classTree, staged, oathId);
    activeMobileBranch = oathId;
    lastSwitchedOath = oathId;
    selectedNodeId = classTree.nodes.find((n) => n.branch === oathId)?.id ?? selectedNodeId;
    onPlaySfx?.('skill-allocate');
    render();
  }

  function handleLoadPreset(presetId) {
    const ctx = getContext();
    if (!ctx.canEdit) {
      onToast?.(ctx.lockReason || 'Cannot load preset while in combat.', 1600);
      return;
    }
    staged = presetAllocation(classTree, presetId);
    activeMobileBranch = staged.oath;
    lastSwitchedOath = null;
    subPanel = null;
    onPlaySfx?.('skill-keystone');
    render();
  }

  function handleApply() {
    const ctx = getContext();
    if (!ctx.canEdit) {
      onToast?.(ctx.lockReason || 'Cannot change skills right now.', 1600);
      return;
    }
    const result = onApply(staged);
    if (!result?.ok) {
      onToast?.(result?.reason ?? 'Unable to apply build.', 2000);
      render();
      return;
    }
    staged = cloneAllocation(getContext().committedAllocation);
    lastSwitchedOath = null;
    onPlaySfx?.('skill-keystone');
    render();
  }

  function renderHeader(view) {
    const header = el('header', 'st-header');
    const titleWrap = el('div', 'st-title-wrap');
    titleWrap.append(
      el('span', 'eyebrow', `${view.className.toUpperCase()} TALENTS`),
      el('h2', 'st-title', 'Skill Tree & Oaths'),
    );

    const pills = el('div', 'st-header-pills');
    const ptsPill = el('span', `st-points-pill${view.unspent > 0 ? ' has-unspent' : ''}`);
    ptsPill.dataset.stPoints = `${view.spent}/${view.budget}`;
    ptsPill.textContent = view.unspent > 0
      ? `${view.spent} / ${view.budget} PTS · ${view.unspent} unspent`
      : `${view.spent} / ${view.budget} PTS`;
    pills.append(ptsPill);

    const diffBtn = el('button', `st-diff-toggle${view.difficulty === 'heroic' ? ' is-heroic' : ''}`);
    diffBtn.type = 'button';
    diffBtn.dataset.stAction = 'toggle-difficulty';
    diffBtn.disabled = !view.canToggleDifficulty;
    diffBtn.setAttribute('aria-pressed', String(view.difficulty === 'heroic'));
    diffBtn.title = view.canToggleDifficulty
      ? 'Toggle Heroic Crypt (+45% enemy HP, +25% enemy damage) before entering the crypt.'
      : 'Difficulty is locked once you enter the crypt.';
    diffBtn.textContent = view.difficulty === 'heroic'
      ? (view.canToggleDifficulty ? 'Heroic Crypt: ON' : 'Heroic Crypt (Locked)')
      : (view.canToggleDifficulty ? 'Heroic Crypt: OFF' : 'Standard (Locked)');
    diffBtn.addEventListener('click', () => {
      onToggleDifficulty?.();
      render();
    });
    pills.append(diffBtn);

    const closeBtn = el('button', 'st-close-btn', '×');
    closeBtn.type = 'button';
    closeBtn.dataset.stAction = 'close';
    closeBtn.setAttribute('aria-label', 'Close Skill Tree (Esc or K)');
    closeBtn.addEventListener('click', () => onClose());
    pills.append(closeBtn);

    header.append(titleWrap, pills);
    return header;
  }

  function renderOathBar(view) {
    const bar = el('section', 'st-oath-bar');
    bar.setAttribute('aria-label', 'Knight Oaths');

    for (const oath of view.oaths) {
      const card = el('button', `st-oath-card${oath.active ? ' is-active' : ''}`);
      card.type = 'button';
      card.dataset.stOath = oath.id;
      card.style.setProperty('--oath-color', oath.color);
      card.setAttribute('aria-pressed', String(oath.active));
      card.disabled = !view.canEdit && !oath.active;

      const iconWrap = el('span', 'st-oath-icon');
      iconWrap.innerHTML = OATH_ICONS[oath.icon] ?? OATH_ICONS.vanguard;

      const copy = el('div', 'st-oath-copy');
      const head = el('div', 'st-oath-head');
      head.append(el('strong', '', oath.name));
      head.append(el('span', 'st-oath-sig-tag', `Key 6 · ${oath.signature.name}`));
      copy.append(head, el('small', '', `${oath.mastery.name}: ${oath.mastery.description}`));

      card.append(iconWrap, copy);
      card.addEventListener('click', () => handleSwitchOath(oath.id));
      bar.append(card);
    }

    if (lastSwitchedOath && view.canEdit) {
      const oathDef = classTree.oaths[lastSwitchedOath];
      const prompt = el('div', 'st-oath-preset-banner');
      prompt.append(
        el('span', '', `Switched to ${oathDef.name} Oath (old Tier 3–5 points refunded).`),
      );
      const loadBtn = el('button', 'st-inline-btn', `Load ${oathDef.name} Starter Preset`);
      loadBtn.type = 'button';
      loadBtn.dataset.stAction = 'load-oath-preset';
      loadBtn.addEventListener('click', () => handleLoadPreset(lastSwitchedOath));
      prompt.append(loadBtn);
      bar.append(prompt);
    }

    return bar;
  }

  function renderBranchColumn(branch, view) {
    const col = el('section', `st-branch${branch.oathLocked ? ' is-oath-locked' : ''}${activeMobileBranch === branch.id ? ' is-mobile-active' : ''}`);
    col.dataset.stBranch = branch.id;
    col.style.setProperty('--branch-color', branch.color);

    const head = el('div', 'st-branch-head');
    head.append(
      el('strong', 'st-branch-name', branch.name),
      el('span', 'st-branch-pts', `${branch.spent} pts`),
    );
    col.append(head);

    const canvasWrap = el('div', 'st-branch-canvas');

    const svg = svgEl('svg', {
      class: 'st-branch-svg',
      viewBox: `0 0 ${BRANCH_VIEWBOX.width} ${BRANCH_VIEWBOX.height}`,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });

    if (branch.showOathDivider) {
      svg.append(svgEl('line', {
        x1: 12,
        y1: branch.oathDividerY,
        x2: BRANCH_VIEWBOX.width - 12,
        y2: branch.oathDividerY,
        class: `st-oath-divider-line${branch.oathLocked ? ' is-locked' : ''}`,
      }));
    }

    for (const edge of branch.edges) {
      svg.append(svgEl('path', {
        d: edge.path,
        class: `st-edge is-${edge.state}`,
      }));
    }
    canvasWrap.append(svg);

    if (branch.showOathDivider) {
      const dividerTag = el('span', `st-oath-divider-tag${branch.oathLocked ? ' is-locked' : ''}`, branch.oathDividerLabel);
      dividerTag.style.top = `${(branch.oathDividerY / BRANCH_VIEWBOX.height) * 100}%`;
      canvasWrap.append(dividerTag);
    }

    for (const node of branch.nodes) {
      const isSelected = view.selectedNode?.id === node.id;
      const btn = el('button', `st-node is-${node.state} shape-${node.shape}${isSelected ? ' is-selected' : ''}`);
      btn.type = 'button';
      btn.dataset.stNode = node.id;
      btn.dataset.stState = node.state;
      btn.style.left = `${node.xPct}%`;
      btn.style.top = `${node.yPct}%`;
      btn.setAttribute('aria-label', `${node.name}, rank ${node.rank} of ${node.maxRank}, ${node.state}`);

      const frame = el('span', 'st-node-frame');
      const iconSpan = el('span', 'st-node-icon');
      iconSpan.innerHTML = SKILL_NODE_ICONS[node.icon] ?? SKILL_NODE_ICONS.sword;
      frame.append(iconSpan);

      const rankBadge = el('span', 'st-node-rank', node.isDormant ? '!' : node.rankText);
      const caption = el('span', 'st-node-caption', node.name);

      btn.append(frame, rankBadge, caption);

      btn.addEventListener('click', () => {
        selectedNodeId = node.id;
        if (node.canIncrement) {
          handleNodeIncrement(node.id);
        } else {
          render();
        }
      });
      btn.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        handleNodeDecrement(node.id);
      });
      btn.addEventListener('mouseenter', () => {
        if (selectedNodeId !== node.id) {
          selectedNodeId = node.id;
          updateInspectorOnly();
        }
      });
      btn.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' || event.key === 'Delete') {
          event.preventDefault();
          handleNodeDecrement(node.id);
        }
      });

      canvasWrap.append(btn);
    }

    // Core column has 3 tiers; nestle the active Oath Signature card cleanly below T3.
    if (branch.id === 'core' && view.activeOath) {
      const sig = view.activeOath.signature;
      const sigBox = el('div', 'st-core-signature');
      sigBox.style.setProperty('--oath-color', view.activeOath.color);
      const sigHead = el('div', 'st-core-sig-head');
      const sigIcon = el('span', 'st-core-sig-icon');
      sigIcon.innerHTML = SIGNATURE_ICONS[sig.icon] ?? SIGNATURE_ICONS.whirlwind;
      const sigTitles = el('div', '');
      sigTitles.append(
        el('span', 'eyebrow', 'KEY 6 · OATH SIGNATURE'),
        el('strong', '', sig.name),
      );
      sigHead.append(sigIcon, sigTitles);
      sigBox.append(
        sigHead,
        el('p', '', sig.description),
        el('small', '', `Cooldown: ${view.stagedSummary.signatureCooldown}s · Damage: ${view.stagedSummary.signatureDamage}`),
      );
      canvasWrap.append(sigBox);
    }

    col.append(canvasWrap);
    return col;
  }

  function buildInspectorContent(view) {
    const node = view.selectedNode;
    const panel = el('aside', 'st-inspector');
    panel.dataset.stInspector = 'true';
    if (!node) return panel;

    panel.style.setProperty('--branch-color', node.branchColor);
    const head = el('div', 'st-inspector-head');
    const titleGroup = el('div', '');
    const tags = [`Tier ${node.tier}`, node.shape === 'choice' ? 'Choice' : node.shape === 'keystone' ? 'Keystone' : node.shape === 'active' ? 'Ability Mod' : 'Passive'];
    if (node.oathOnly) tags.push('Oath Exclusive');
    titleGroup.append(
      el('span', 'eyebrow', tags.join(' · ')),
      el('h3', 'st-inspector-title', node.name),
    );

    const rankControls = el('div', 'st-rank-controls');
    const minusBtn = el('button', 'st-rank-btn', '−');
    minusBtn.type = 'button';
    minusBtn.dataset.stAction = 'decrement-selected';
    minusBtn.disabled = !node.canDecrement;
    minusBtn.setAttribute('aria-label', `Remove rank from ${node.name}`);
    minusBtn.addEventListener('click', () => handleNodeDecrement(node.id));

    const rankText = el('span', 'st-rank-pill', `${node.rank} / ${node.maxRank}`);

    const plusBtn = el('button', 'st-rank-btn', '+');
    plusBtn.type = 'button';
    plusBtn.dataset.stAction = 'increment-selected';
    plusBtn.disabled = !node.canIncrement;
    plusBtn.setAttribute('aria-label', `Add rank to ${node.name}`);
    plusBtn.addEventListener('click', () => handleNodeIncrement(node.id));

    rankControls.append(minusBtn, rankText, plusBtn);
    head.append(titleGroup, rankControls);
    panel.append(head);

    if (node.isDormant) {
      panel.append(el('p', 'st-inspector-warn is-dormant', `DORMANT — ${node.unlockReason} Restore prerequisite or refund dormant points before applying.`));
    } else if (!node.unlocked || node.unlockReason) {
      panel.append(el('p', 'st-inspector-warn', node.unlockReason));
    }

    if (node.shape === 'choice' && Array.isArray(node.options)) {
      const choiceGrid = el('div', 'st-choice-grid');
      for (const option of node.options) {
        const picked = node.rank > 0 && node.selectedOptionId === option.id;
        const optBtn = el('button', `st-choice-option${picked ? ' is-picked' : ''}`);
        optBtn.type = 'button';
        optBtn.dataset.stChoiceOption = option.id;
        optBtn.disabled = !view.canEdit || (node.rank === 0 && !node.canIncrement);
        optBtn.append(
          el('strong', '', option.name),
          el('span', '', option.description),
        );
        optBtn.addEventListener('click', () => handleNodeIncrement(node.id, option.id));
        choiceGrid.append(optBtn);
      }
      panel.append(choiceGrid);
    } else if (Array.isArray(node.rankDescriptions)) {
      const rankList = el('ul', 'st-rank-list');
      node.rankDescriptions.forEach((desc, index) => {
        const rankNum = index + 1;
        const li = el('li', rankNum === node.rank ? 'is-current' : rankNum === node.rank + 1 ? 'is-next' : '');
        li.append(el('strong', '', `R${rankNum}`), el('span', '', desc));
        rankList.append(li);
      });
      panel.append(rankList);
    }

    panel.append(el('p', 'st-inspector-hint', 'Left-click node to add rank · Right-click or Backspace to refund.'));
    return panel;
  }

  function updateInspectorOnly() {
    const ctx = getContext();
    const view = buildSkillTreeView({
      worldData,
      classTree,
      committedAllocation: ctx.committedAllocation,
      stagedAllocation: staged,
      equippedItem: ctx.equippedItem,
      canEdit: ctx.canEdit,
      lockReason: ctx.lockReason,
      mode: ctx.mode,
      difficulty: ctx.difficulty,
      loadouts: ctx.loadouts,
      selectedNodeId,
    });
    const existing = root.querySelector('[data-st-inspector]');
    if (existing) existing.replaceWith(buildInspectorContent(view));
    for (const btn of root.querySelectorAll('[data-st-node]')) {
      btn.classList.toggle('is-selected', btn.dataset.stNode === view.selectedNode?.id);
    }
  }

  function renderDeltaStrip(view) {
    const strip = el('section', 'st-delta-strip');
    strip.setAttribute('aria-label', 'Live build stats preview');
    for (const row of view.deltas) {
      const cell = el('div', `st-delta-cell is-${row.trend}`);
      cell.append(el('span', 'st-delta-label', row.label));
      const val = el('strong', 'st-delta-val');
      if (row.trend === 'same') {
        val.textContent = `${row.after}${row.unit}${row.extra ? ` · ${row.extra}` : ''}`;
      } else if (row.oathChanged) {
        val.textContent = `${row.after}${row.unit}${row.extra ? ` · ${row.extra}` : ''}`;
      } else {
        val.textContent = `${row.before}${row.unit} → ${row.after}${row.unit}`;
      }
      cell.append(val);
      strip.append(cell);
    }
    return strip;
  }

  function renderSubPanel(view) {
    if (!subPanel) return null;
    const drawer = el('section', 'st-subpanel');
    drawer.dataset.stSubpanel = subPanel;

    if (subPanel === 'loadouts') {
      const head = el('div', 'st-subpanel-head');
      head.append(el('strong', '', 'Presets & Saved Loadouts'));
      const closeBtn = el('button', 'st-inline-btn', 'Done');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', () => { subPanel = null; render(); });
      head.append(closeBtn);
      drawer.append(head);

      const presetRow = el('div', 'st-preset-row');
      for (const preset of view.presets) {
        const btn = el('button', 'st-inline-btn', preset.name);
        btn.type = 'button';
        btn.dataset.stPreset = preset.id;
        btn.disabled = !view.canEdit;
        btn.addEventListener('click', () => handleLoadPreset(preset.id));
        presetRow.append(btn);
      }
      drawer.append(presetRow);

      const saveForm = el('div', 'st-save-row');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.maxLength = 32;
      nameInput.placeholder = 'Name current build…';
      nameInput.value = loadoutNameDraft;
      nameInput.dataset.stInput = 'loadout-name';
      nameInput.addEventListener('input', () => { loadoutNameDraft = nameInput.value; });
      const saveBtn = el('button', 'st-inline-btn is-primary', 'Save Loadout');
      saveBtn.type = 'button';
      saveBtn.dataset.stAction = 'save-loadout';
      saveBtn.addEventListener('click', () => {
        const result = onSaveLoadout?.(loadoutNameDraft || `${view.activeOath.name} Build`, staged);
        if (!result?.ok) {
          loadoutError = result?.reason ?? 'Unable to save loadout.';
        } else {
          loadoutNameDraft = '';
          loadoutError = '';
          onToast?.(`Saved loadout "${result.name}".`, 1500);
        }
        render();
      });
      saveForm.append(nameInput, saveBtn);
      drawer.append(saveForm);

      if (loadoutError) drawer.append(el('p', 'st-subpanel-error', loadoutError));

      if (view.loadouts.length > 0) {
        const list = el('div', 'st-loadout-list');
        for (const item of view.loadouts) {
          const row = el('div', 'st-loadout-item');
          const loadBtn = el('button', 'st-loadout-load', `${item.name} (${classTree.oaths[item.allocation?.oath]?.name ?? item.allocation?.oath})`);
          loadBtn.type = 'button';
          loadBtn.disabled = !view.canEdit;
          loadBtn.addEventListener('click', () => {
            staged = cloneAllocation(item.allocation);
            activeMobileBranch = staged.oath;
            lastSwitchedOath = null;
            subPanel = null;
            onPlaySfx?.('skill-allocate');
            render();
          });
          const delBtn = el('button', 'st-loadout-del', '×');
          delBtn.type = 'button';
          delBtn.setAttribute('aria-label', `Delete loadout ${item.name}`);
          delBtn.addEventListener('click', () => {
            onDeleteLoadout?.(item.name);
            render();
          });
          row.append(loadBtn, delBtn);
          list.append(row);
        }
        drawer.append(list);
      } else {
        drawer.append(el('p', 'st-subpanel-muted', 'No custom loadouts saved yet (up to 6).'));
      }
      return drawer;
    }

    // Export / Import Build String panel
    const head = el('div', 'st-subpanel-head');
    head.append(el('strong', '', 'Export / Import Build String'));
    const closeBtn = el('button', 'st-inline-btn', 'Done');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => { subPanel = null; shareError = ''; render(); });
    head.append(closeBtn);
    drawer.append(head);

    const exportStr = exportSkillBuild(staged);
    const expRow = el('div', 'st-save-row');
    const expInput = document.createElement('input');
    expInput.type = 'text';
    expInput.readOnly = true;
    expInput.value = exportStr;
    expInput.dataset.stInput = 'export-string';
    expInput.setAttribute('aria-label', 'Exported build string');
    const copyBtn = el('button', 'st-inline-btn', 'Copy');
    copyBtn.type = 'button';
    copyBtn.dataset.stAction = 'copy-export';
    copyBtn.addEventListener('click', () => {
      expInput.select();
      navigator.clipboard?.writeText(exportStr).catch(() => {});
      onToast?.('Build string copied.', 1300);
    });
    expRow.append(expInput, copyBtn);
    drawer.append(expRow);

    const impRow = el('div', 'st-save-row');
    const impInput = document.createElement('input');
    impInput.type = 'text';
    impInput.placeholder = 'Paste Base64 build string to import…';
    impInput.value = importDraft;
    impInput.dataset.stInput = 'import-string';
    impInput.setAttribute('aria-label', 'Import build string');
    impInput.addEventListener('input', () => { importDraft = impInput.value; });
    const impBtn = el('button', 'st-inline-btn is-primary', 'Import');
    impBtn.type = 'button';
    impBtn.dataset.stAction = 'import-string';
    impBtn.disabled = !view.canEdit;
    impBtn.addEventListener('click', () => {
      const parsed = importSkillBuild(importDraft, worldData);
      if (!parsed.ok) {
        shareError = parsed.reason;
        render();
        return;
      }
      staged = cloneAllocation(parsed.allocation);
      activeMobileBranch = staged.oath;
      lastSwitchedOath = null;
      importDraft = '';
      shareError = '';
      subPanel = null;
      onPlaySfx?.('skill-keystone');
      onToast?.('Build string loaded into staging. Click Apply to commit.', 1800);
      render();
    });
    impRow.append(impInput, impBtn);
    drawer.append(impRow);

    if (shareError) {
      const err = el('p', 'st-subpanel-error', shareError);
      err.dataset.stError = 'share';
      drawer.append(err);
    }

    return drawer;
  }

  function renderFooter(view) {
    const footer = el('footer', 'st-footer');
    const left = el('div', 'st-footer-group');

    const loadoutsBtn = el('button', `st-btn secondary${subPanel === 'loadouts' ? ' is-open' : ''}`, 'Presets & Loadouts');
    loadoutsBtn.type = 'button';
    loadoutsBtn.dataset.stAction = 'toggle-loadouts';
    loadoutsBtn.addEventListener('click', () => {
      subPanel = subPanel === 'loadouts' ? null : 'loadouts';
      loadoutError = '';
      render();
    });

    const shareBtn = el('button', `st-btn secondary${subPanel === 'share' ? ' is-open' : ''}`, 'Import / Export');
    shareBtn.type = 'button';
    shareBtn.dataset.stAction = 'toggle-share';
    shareBtn.addEventListener('click', () => {
      subPanel = subPanel === 'share' ? null : 'share';
      shareError = '';
      render();
    });

    left.append(loadoutsBtn, shareBtn);

    const right = el('div', 'st-footer-group');

    if (view.dormantCount > 0) {
      const refundBtn = el('button', 'st-btn warning', `Refund Dormant (${view.dormantCount})`);
      refundBtn.type = 'button';
      refundBtn.dataset.stAction = 'refund-dormant';
      refundBtn.disabled = !view.canEdit;
      refundBtn.addEventListener('click', () => {
        staged = refundDormantNodes(classTree, staged);
        onPlaySfx?.('skill-respec');
        render();
      });
      right.append(refundBtn);
    }

    const resetBtn = el('button', 'st-btn secondary', 'Reset All');
    resetBtn.type = 'button';
    resetBtn.dataset.stAction = 'reset-all';
    resetBtn.disabled = !view.canEdit || view.spent === 0;
    resetBtn.addEventListener('click', () => {
      staged = emptyAllocation(classTree, staged.oath);
      lastSwitchedOath = null;
      onPlaySfx?.('skill-respec');
      render();
    });

    const revertBtn = el('button', 'st-btn secondary', 'Revert');
    revertBtn.type = 'button';
    revertBtn.dataset.stAction = 'revert';
    revertBtn.disabled = !view.dirty;
    revertBtn.addEventListener('click', () => {
      staged = cloneAllocation(getContext().committedAllocation);
      lastSwitchedOath = null;
      render();
    });

    const applyBtn = el('button', 'st-btn primary', view.applyLabel);
    applyBtn.type = 'button';
    applyBtn.dataset.stAction = 'apply';
    applyBtn.disabled = !view.canApply;
    applyBtn.addEventListener('click', handleApply);

    right.append(resetBtn, revertBtn, applyBtn);
    footer.append(left, right);
    return footer;
  }

  function render() {
    const prevFocus = document.activeElement instanceof HTMLElement && root.contains(document.activeElement)
      ? document.activeElement
      : null;
    const focusNodeId = prevFocus?.dataset?.stNode ?? null;
    const focusAction = prevFocus?.dataset?.stAction ?? null;

    const ctx = getContext();
    if (!staged) staged = cloneAllocation(ctx.committedAllocation);
    const view = buildSkillTreeView({
      worldData,
      classTree,
      committedAllocation: ctx.committedAllocation,
      stagedAllocation: staged,
      equippedItem: ctx.equippedItem,
      canEdit: ctx.canEdit,
      lockReason: ctx.lockReason,
      mode: ctx.mode,
      difficulty: ctx.difficulty,
      loadouts: ctx.loadouts,
      selectedNodeId,
    });
    selectedNodeId = view.selectedNode?.id ?? selectedNodeId;

    const shell = el('div', 'st-shell');
    shell.append(renderHeader(view));

    if (!view.canEdit && view.lockReason) {
      const lockBanner = el('div', 'st-lock-banner', view.lockReason);
      lockBanner.dataset.stLockBanner = 'true';
      shell.append(lockBanner);
    }

    shell.append(renderOathBar(view));

    // Narrow-viewport branch tabs (< 960px).
    const mobileTabs = el('div', 'st-mobile-tabs');
    mobileTabs.setAttribute('role', 'tablist');
    for (const branch of view.branches) {
      const tab = el('button', `st-mobile-tab${activeMobileBranch === branch.id ? ' is-active' : ''}`, `${branch.name} (${branch.spent})`);
      tab.type = 'button';
      tab.role = 'tab';
      tab.dataset.stMobileTab = branch.id;
      tab.style.setProperty('--branch-color', branch.color);
      tab.setAttribute('aria-selected', String(activeMobileBranch === branch.id));
      tab.addEventListener('click', () => {
        activeMobileBranch = branch.id;
        selectedNodeId = branch.nodes[0]?.id ?? selectedNodeId;
        render();
      });
      mobileTabs.append(tab);
    }
    shell.append(mobileTabs);

    const body = el('div', 'st-body');
    const grid = el('div', 'st-columns');
    for (const branch of view.branches) {
      grid.append(renderBranchColumn(branch, view));
    }
    body.append(grid, buildInspectorContent(view));
    shell.append(body);

    const drawer = renderSubPanel(view);
    if (drawer) shell.append(drawer);

    shell.append(renderDeltaStrip(view));
    shell.append(renderFooter(view));

    root.replaceChildren(shell);

    if (focusNodeId) {
      root.querySelector(`[data-st-node="${focusNodeId}"]`)?.focus({ preventScroll: true });
    } else if (focusAction) {
      const targetBtn = root.querySelector(`[data-st-action="${focusAction}"]`);
      if (targetBtn && !targetBtn.disabled) targetBtn.focus({ preventScroll: true });
    }
  }

  return {
    open,
    refresh,
    closeSubPanelOrModal,
    hasOpenSubPanel: () => Boolean(subPanel),
  };
}

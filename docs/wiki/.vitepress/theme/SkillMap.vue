<script setup>
import { ref, computed } from "vue";
import { withBase } from "vitepress";
import { data } from "../../skills.data.mjs";
import { usedBy } from "../skill-map.mjs";

const tab = ref("app");
const focus = ref(null);
const hiSkill = ref(null);

const appSkills = data.skills.map((skill) => ({ ...skill, where: null }));
const devSkills = Object.entries(data.map.dev.skills).map(([name, value]) => ({
  name,
  description: value.description,
  scripts: [],
  where: value.where,
}));

const lanes = computed(() =>
  tab.value === "app" ? data.map.app.lanes : data.map.dev.lanes,
);
const steps = computed(() =>
  tab.value === "app" ? data.map.app.steps : data.map.dev.steps,
);
const currentSkills = computed(() =>
  tab.value === "app" ? appSkills : devSkills,
);

function switchTab(next) {
  if (tab.value === next) return;
  tab.value = next;
  focus.value = null;
  hiSkill.value = null;
}

function setFocus(step) {
  focus.value = step;
}

function stepsIn(lane) {
  return steps.value.filter((step) => step.lane === lane);
}

function stepClass(step) {
  const active = hiSkill.value;
  const hit = active !== null && Array.isArray(step.skills) && step.skills.includes(active);
  return {
    focus: focus.value !== null && focus.value.name === step.name,
    hi: hit,
    dim: active !== null && !hit,
  };
}

function whereText(step) {
  return step.hint ? `${step.lane} · ${step.hint}` : step.lane;
}

function findSkill(name) {
  return currentSkills.value.find((skill) => skill.name === name);
}

function skillDescription(name) {
  const skill = findSkill(name);
  return skill && skill.description ? skill.description : "—";
}

function scriptsLabel(name) {
  const skill = findSkill(name);
  if (!skill) return "—";
  if (tab.value === "app") {
    return skill.scripts.length > 0 ? skill.scripts.join(" · ") : "—";
  }
  return skill.where || "—";
}

function usedOn(name) {
  const names = usedBy(steps.value, name);
  return names.length > 0 ? names.join("、") : "—";
}

function byOf(step) {
  return data.by[step.by];
}

function fileName(path) {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

function fileUrl(path) {
  return "https://github.com/GongJiYang/xuegen/blob/desktop/" + path;
}
</script>

<template>
  <div class="sm">
    <div class="sm-tabs">
      <button
        type="button"
        class="sm-tab"
        :class="{ on: tab === 'app' }"
        @click="switchTab('app')"
      >
        学根里（学习时）
      </button>
      <button
        type="button"
        class="sm-tab"
        :class="{ on: tab === 'dev' }"
        @click="switchTab('dev')"
      >
        开发时（Claude / Devin / DeepSeek）
      </button>
    </div>

    <div class="sm-map">
      <div class="sm-lanes">
        <div v-for="lane in lanes" :key="lane" class="sm-lane">
          <div class="sm-ln">{{ lane }}</div>
          <div class="sm-steps">
            <template v-for="(step, index) in stepsIn(lane)" :key="step.name">
              <span class="sm-cell">
                <span v-if="index > 0" class="sm-arr">→</span>
                <button
                  type="button"
                  class="sm-step"
                  :class="stepClass(step)"
                  @mouseenter="setFocus(step)"
                  @focus="setFocus(step)"
                >
                  {{ step.name }}
                  <small v-if="step.hint">{{ step.hint }}</small>
                </button>
              </span>
            </template>
          </div>
        </div>
      </div>

      <aside class="sm-panel">
        <template v-if="focus">
          <h4>{{ focus.name }}</h4>
          <div v-if="tab === 'app'" class="sm-meta">
            <p><b>靠什么</b> {{ byOf(focus).name }} · {{ byOf(focus).note }}</p>
            <p><b>做什么</b> {{ focus.what }}</p>
            <p v-if="focus.writes"><b>写进库</b> {{ focus.writes }}</p>
          </div>
          <p class="sm-where">{{ whereText(focus) }}</p>
          <template v-if="tab === 'app' && focus.skills && focus.skills.length">
            <div v-for="skillName in focus.skills" :key="skillName" class="sm-sk">
              <b>{{ skillName }}</b>
              <p>{{ skillDescription(skillName) }}</p>
              <p><code>{{ scriptsLabel(skillName) }}</code></p>
              <p v-if="tab === 'app'">
                <a
                  :href="'https://github.com/GongJiYang/xuegen/blob/desktop/skills/' + skillName + '/SKILL.md'"
                  target="_blank"
                  rel="noreferrer"
                  >skills/{{ skillName }}/SKILL.md</a
                >
              </p>
            </div>
          </template>
          <template v-else-if="tab !== 'app'">
            <div v-for="skillName in focus.skills" :key="skillName" class="sm-sk">
              <b>{{ skillName }}</b>
              <p>{{ skillDescription(skillName) }}</p>
              <p><code>{{ scriptsLabel(skillName) }}</code></p>
            </div>
          </template>
          <div v-if="tab === 'app' && focus.files && focus.files.length" class="sm-files">
            <b>相关文件</b>
            <p v-for="file in focus.files" :key="file">
              <a :href="fileUrl(file)" :title="file" target="_blank" rel="noreferrer">{{ fileName(file) }}</a>
            </p>
          </div>
          <a v-if="focus.doc" class="sm-doc" :href="withBase(focus.doc)"
            >→ 去功能页看这一步</a
          >
        </template>
        <p v-else class="sm-empty">悬停左边任意一步，这里显示它用的技能。</p>
      </aside>
    </div>

    <table class="sm-table">
      <thead>
        <tr>
          <th>技能</th>
          <th>一句话</th>
          <th>脚本</th>
          <th>用在哪几步</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="skill in currentSkills"
          :key="skill.name"
          @mouseenter="hiSkill = skill.name"
          @mouseleave="hiSkill = null"
        >
          <td>{{ skill.name }}</td>
          <td>{{ skill.description }}</td>
          <td>{{ scriptsLabel(skill.name) }}</td>
          <td>{{ usedOn(skill.name) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.sm-tabs {
  border-bottom: 1px solid var(--vp-c-divider);
}
.sm-tab {
  padding: 6px 14px;
  color: var(--vp-c-text-2);
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  cursor: pointer;
  font-size: 14px;
}
.sm-tab.on {
  color: var(--vp-c-brand-1);
  border-bottom: 2px solid var(--vp-c-brand-1);
}
.sm-map {
  display: grid;
  grid-template-columns: 1fr 260px;
  gap: 20px;
  align-items: start;
  margin-top: 16px;
}
.sm-lane {
  display: grid;
  grid-template-columns: 72px 1fr;
  border-top: 1px dashed var(--vp-c-divider);
  padding: 10px 0;
}
.sm-lane:first-child {
  border-top: none;
}
.sm-ln {
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.sm-steps {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.sm-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sm-arr {
  color: var(--vp-c-text-3);
  font-size: 12px;
}
.sm-step {
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 13px;
  line-height: 20px;
  background: var(--vp-c-bg);
  text-align: left;
  transition:
    background 0.12s,
    border-color 0.12s;
  cursor: pointer;
}
.sm-step small {
  display: block;
  font-size: 11px;
  line-height: 14px;
  color: var(--vp-c-text-2);
}
.sm-step:hover,
.sm-step.focus {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
.sm-step.hi {
  border-color: var(--vp-c-warning-1);
  background: var(--vp-c-warning-soft);
}
.sm-step.dim {
  opacity: 0.35;
}
.sm-panel {
  position: sticky;
  top: calc(var(--vp-nav-height) + 12px);
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  padding: 14px 16px;
  background: var(--vp-c-bg-soft);
  font-size: 13px;
  min-height: 220px;
}
.sm-panel h4 {
  margin: 0 0 2px;
  font-size: 15px;
}
.sm-empty {
  color: var(--vp-c-text-2);
}
.sm-where {
  color: var(--vp-c-text-2);
  font-size: 12px;
  margin: 0 0 10px;
}
.sm-sk {
  border-top: 1px solid var(--vp-c-divider);
  padding: 8px 0;
}
.sm-sk b {
  color: var(--vp-c-brand-1);
}
.sm-sk p {
  margin: 2px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--vp-c-text-2);
}
.sm-meta {
  margin: 6px 0 8px;
}
.sm-meta p {
  margin: 2px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--vp-c-text-2);
}
.sm-meta b,
.sm-files b {
  color: var(--vp-c-text-1);
  font-weight: 600;
}
.sm-files {
  border-top: 1px solid var(--vp-c-divider);
  padding: 8px 0;
}
.sm-files p {
  margin: 2px 0;
  font-size: 12px;
  line-height: 18px;
}
.sm-files a {
  color: var(--vp-c-brand-1);
  word-break: break-all;
}
.sm-doc {
  display: inline-block;
  margin-top: 6px;
  font-size: 12px;
}
.sm-table {
  width: 100%;
  font-size: 13px;
  margin-top: 24px;
}
.sm-table th,
.sm-table td {
  text-align: left;
  padding: 6px 8px;
  border-bottom: 1px solid var(--vp-c-divider);
  vertical-align: top;
}
.sm-table th {
  color: var(--vp-c-text-2);
  font-weight: 600;
}
@media (max-width: 900px) {
  .sm-map {
    grid-template-columns: 1fr;
  }
  .sm-panel {
    position: static;
  }
}
</style>

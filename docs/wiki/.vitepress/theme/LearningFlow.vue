<script setup>
import { withBase } from "vitepress";
import { data } from "../../skills.data.mjs";

const lanes = data.map.app.lanes;

function stepsIn(lane) {
  return data.map.app.steps.filter((step) => step.lane === lane);
}

function byOf(step) {
  return data.by[step.by];
}
</script>

<template>
  <div class="lf">
    <section v-for="lane in lanes" :key="lane" class="lf-lane">
      <h2>{{ lane }}</h2>
      <div class="lf-scroll">
        <table class="lf-table">
          <colgroup>
            <col class="lf-col-step" />
            <col class="lf-col-by" />
            <col class="lf-col-trigger" />
            <col class="lf-col-what" />
            <col class="lf-col-writes" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">步骤</th>
              <th scope="col">靠什么</th>
              <th scope="col">什么时候</th>
              <th scope="col">做什么</th>
              <th scope="col">写进库</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="step in stepsIn(lane)" :key="step.id">
              <td class="lf-step">
                <a v-if="step.doc" :href="withBase(step.doc)">{{ step.name }}</a>
                <span v-else>{{ step.name }}</span>
              </td>
              <td>
                <span class="lf-by">{{ byOf(step).name }}</span>
              </td>
              <td>{{ step.trigger }}</td>
              <td>{{ step.what }}</td>
              <td>{{ step.writes || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.lf {
  max-width: 100%;
  overflow-x: hidden;
}
.lf-lane {
  margin: 28px 0 0;
  min-width: 0;
}
.lf-lane h2 {
  margin: 0 0 10px;
  padding: 0;
  border-top: none;
  font-size: 18px;
  line-height: 26px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}
.lf-scroll {
  max-width: 100%;
  overflow-x: auto;
}
.lf-table {
  width: 100%;
  min-width: 720px;
  display: table;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-1);
}
.lf-col-step {
  width: 16%;
}
.lf-col-by {
  width: 11%;
}
.lf-col-trigger {
  width: 25%;
}
.lf-col-what {
  width: 30%;
}
.lf-col-writes {
  width: 18%;
}
.lf-table th,
.lf-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--vp-c-divider);
  text-align: left;
  vertical-align: top;
  overflow-wrap: break-word;
}
.lf-table th {
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 12px;
  line-height: 18px;
  font-weight: 600;
}
.lf-step {
  font-weight: 500;
}
.lf-step a {
  color: var(--vp-c-brand-1);
  text-decoration: none;
}
.lf-step a:hover {
  text-decoration: underline;
}
.lf-by {
  display: block;
  color: var(--vp-c-text-1);
  font-size: 13px;
  line-height: 20px;
}
</style>

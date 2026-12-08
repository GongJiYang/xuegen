<!-- 文档站首页（#348 样张）：Vue Bits BlurText 标题 + SpotlightCard 功能卡；正文页不受影响。 -->
<script setup>
import { useData } from "vitepress";
import { computed } from "vue";
import BlurText from "./components/BlurText.vue";
import SpotlightCard from "./components/SpotlightCard.vue";

const { frontmatter, isDark } = useData();
const hero = computed(() => frontmatter.value.hero ?? {});
const features = computed(() => frontmatter.value.vbFeatures ?? []);
const props = defineProps({ part: { type: String, default: "hero" } });
</script>

<template>
  <!-- BlurText / SpotlightCard 在 setup 里用到 window，构建时的服务端渲染会报错，只在浏览器里渲染。 -->
  <section v-if="props.part === 'hero'" class="vb-hero">
    <ClientOnly>
    <BlurText :text="hero.name" animate-by="letters" direction="top" :delay="80" :step-duration="0.45" class-name="vb-name" trigger="load" />
    <BlurText :text="hero.text" animate-by="letters" direction="top" :delay="25" :step-duration="0.4" class-name="vb-text" trigger="load" />
    </ClientOnly>
  </section>
  <section v-else class="vb-grid">
    <ClientOnly>
    <SpotlightCard v-for="f in features" :key="f.title" class-name="vb-card" :theme="isDark ? 'dark' : 'light'"
      :spotlight-color="isDark ? 'rgba(168, 177, 255, 0.22)' : 'rgba(52, 81, 178, 0.14)'">
      <h3>{{ f.title }}</h3>
      <p>{{ f.details }}</p>
    </SpotlightCard>
    </ClientOnly>
  </section>
</template>

<style scoped>
.vb-hero { position: relative; width: min(1152px, calc(100% - 128px)); margin: 0 auto; padding: 72px 0 8px; }
.vb-hero::before { content: ""; position: absolute; inset: -40px 0 -20px; z-index: -1; pointer-events: none;
  background-image: radial-gradient(var(--vp-c-divider) 1px, transparent 1.2px); background-size: 22px 22px;
  -webkit-mask-image: radial-gradient(ellipse 70% 80% at 30% 40%, #000 30%, transparent 75%); mask-image: radial-gradient(ellipse 70% 80% at 30% 40%, #000 30%, transparent 75%); }
.vb-hero :deep(.vb-name) { margin: 0; font-size: 56px; line-height: 64px; font-weight: 700; color: var(--vp-c-brand-1); }
.vb-hero :deep(.vb-text) { margin: 8px 0 0; max-width: 640px; font-size: 32px; line-height: 42px; font-weight: 700; color: var(--vp-c-text-1); }
.vb-grid { width: min(1152px, calc(100% - 128px)); margin: 0 auto; padding: 32px 0 64px; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.vb-grid :deep(.vb-card) { padding: 22px 24px; border-radius: 12px; }
.vb-grid h3 { margin: 0; font-size: 16px; line-height: 24px; color: var(--vp-c-text-1); }
.vb-grid p { margin: 8px 0 0; font-size: 14px; line-height: 24px; color: var(--vp-c-text-2); }
@media (max-width: 959px) { .vb-hero, .vb-grid { width: calc(100% - 96px); } }
@media (max-width: 640px) { .vb-hero, .vb-grid { width: calc(100% - 48px); } .vb-hero { padding-top: 48px; } .vb-hero :deep(.vb-name) { font-size: 40px; line-height: 48px; } .vb-hero :deep(.vb-text) { font-size: 22px; line-height: 30px; } }
</style>

<style>
/* 默认 hero 的标题与副标题由上面的 BlurText 代替，按钮保留。 */
.VPHome .VPHero .name, .VPHome .VPHero .text { display: none; }
.VPHome .VPHero { padding-top: 16px !important; }
/* Vue Bits 组件按 Tailwind 写类名；文档站没有 Tailwind，只补这几个用到的。 */
.blur-text { display: flex; flex-wrap: wrap; }
.blur-text .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.blur-text .select-none { user-select: none; }
.blur-text .inline-block { display: inline-block; }
/* 中文没有空格，整句是一个「词」：词容器改成 inline，字和字之间才能换行。 */
.blur-text > .inline-flex { display: inline; }
</style>

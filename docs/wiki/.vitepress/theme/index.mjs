import DefaultTheme from "vitepress/theme";
import { h } from "vue";
import LearningFlow from "./LearningFlow.vue";
import SkillMap from "./SkillMap.vue";
import VbHome from "./VbHome.vue";

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { "home-hero-before": () => h(VbHome, { part: "hero" }), "home-features-before": () => h(VbHome, { part: "features" }) }),
  enhanceApp({ app }) {
    app.component("LearningFlow", LearningFlow);
    app.component("SkillMap", SkillMap);
  },
};

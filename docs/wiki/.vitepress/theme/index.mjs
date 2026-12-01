import DefaultTheme from "vitepress/theme";
import SkillMap from "./SkillMap.vue";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("SkillMap", SkillMap);
  },
};

// Android 15 makes a TextView wrap a line whose ink reaches past its advance width, and React Native still measures
// text by the advance alone. A Thai word ending in a raised mark ("สัปดาห์") then wraps to a line that was never given
// room, and disappears. This keeps the rule both sides agree on.
const { withAndroidStyles, AndroidConfig } = require("expo/config-plugins");

const STYLE = "PulseTextView";

module.exports = function withTextWidth(config) {
  return withAndroidStyles(config, (c) => {
    const { resources } = c.modResults;
    resources.$ = { ...resources.$, "xmlns:tools": "http://schemas.android.com/tools" };
    resources.style = (resources.style ?? []).filter((s) => s.$.name !== STYLE);
    resources.style.push({
      $: { name: STYLE, parent: "android:Widget.Material.TextView" },
      item: [{ $: { name: "android:useBoundsForWidth", "tools:targetApi": "35" }, _: "false" }],
    });
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "android:textViewStyle",
      value: `@style/${STYLE}`,
    });
    return c;
  });
};

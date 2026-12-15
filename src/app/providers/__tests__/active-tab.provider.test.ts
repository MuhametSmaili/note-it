import { activeTabProvider } from "../active-tab.provider";

describe("activeTabProvider", () => {
  it("leaves focus mode when the tab changes", () => {
    expect(activeTabProvider({ activeTab: 0, focusMode: true }, { type: "TAB_HANDLER", payload: 1 })).toEqual({
      activeTab: 1,
      focusMode: false,
    });
  });
});

import React from "react";

type Dispatch = (action: Action) => void;
type State = { activeTab: number; focusMode: boolean };
type ActiveTabProviderProps = { children: React.ReactNode };
type Action = { type: "TAB_HANDLER"; payload: number } | { type: "FOCUS_MODE"; payload: boolean };

const ActiveTabStateContext = React.createContext<{ state: State; dispatch: Dispatch } | undefined>(undefined);

export function activeTabProvider(state: State, action: Action): State {
  switch (action.type) {
    case "TAB_HANDLER": {
      return { activeTab: action.payload, focusMode: false };
    }
    case "FOCUS_MODE": {
      return { ...state, focusMode: action.payload };
    }
    default: {
      throw new Error("Unhandled tab action.");
    }
  }
}

const ActiveTabProvider = ({ children }: ActiveTabProviderProps) => {
  const [state, dispatch] = React.useReducer(activeTabProvider, { activeTab: 0, focusMode: false });
  const value = { state, dispatch };
  return <ActiveTabStateContext.Provider value={value}>{children}</ActiveTabStateContext.Provider>;
};

function useTab() {
  const context = React.useContext(ActiveTabStateContext);
  if (context === undefined) {
    throw new Error("useTab must be used within the TabProvider");
  }
  return context;
}

export { ActiveTabProvider, useTab };

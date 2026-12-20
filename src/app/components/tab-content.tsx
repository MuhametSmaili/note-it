import type { JSX } from "react";

type TabContentProps = {
  isActive: boolean;
  children: JSX.Element;
};

const TabContent = (props: TabContentProps) =>
  props.isActive ? (
    <main className="relative h-full w-full min-w-0 overflow-y-auto px-4 py-2">{props.children}</main>
  ) : null;

export default TabContent;

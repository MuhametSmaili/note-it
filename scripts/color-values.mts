import { find, lexer, parse } from "@eslint/css-tree";
import type { CssNode, FunctionNode, FunctionNodePlain, LexerMatchResult } from "@eslint/css-tree";
import type { Context, ESTree, Visitor } from "@oxlint/plugins";

const colorFunctions = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)$/i;
const colorProperties = /(?:color|shadow|^(?:background|border|outline|fill|stroke|filter|mask|text-decoration))/i;
const colorUtilities =
  /^(?:accent|bg|border|caret|decoration|divide|fill|from|outline|ring|shadow|stroke|text|to|via)(?:-|$)/;
const classAttributes = new Set(["class", "className"]);
const message = "Use a color token from src/styles/tailwind.css.";

function usesColorToken(node: FunctionNode | FunctionNodePlain) {
  const [first, second] = node.children;
  if (first?.type === "Identifier" && first.name.toLowerCase() === "from") return true;
  return (
    first?.type === "Function" &&
    first.name.toLowerCase() === "var" &&
    (!second || (second.type === "Operator" && /^[/,]$/.test(second.value.trim())))
  );
}

export function findRawColor(value: CssNode, property?: string) {
  let match: LexerMatchResult | undefined;
  return find(value, (node) => {
    if (node.type === "Hash") return /^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(node.value);
    if (node.type === "Function" && colorFunctions.test(node.name)) return !usesColorToken(node);
    if (node.type !== "Identifier" || !lexer.matchType("named-color", node).matched) return false;
    if (!property || property.startsWith("--")) return true;
    match ??= lexer.matchProperty(property, value);
    return match.matched ? match.isType(node, "named-color") : colorProperties.test(property);
  });
}

function hasRawColor(value: string, property?: string) {
  try {
    return findRawColor(parse(value, { context: "value", parseCustomProperty: true }), property) !== null;
  } catch (error) {
    if (error instanceof Error && error.name === "SyntaxError") return false;
    throw error;
  }
}

function hasRawClassColor(value: string) {
  return value.split(/\s+/).some((className) => {
    const arbitrary = /(?:^|:)!?([\w-]+)?\[([^[\]]+)\](?:\/\S+)?!?$/.exec(className);
    const payload = arbitrary?.[2];
    if (!payload) return false;
    const declaration = /^([\w-]+):(.+)$/.exec(payload);
    const property = declaration?.[1] ?? (colorUtilities.test(arbitrary[1] ?? "") ? undefined : "unknown");
    return hasRawColor((declaration?.[2] ?? payload).replaceAll("_", " "), property);
  });
}

function styleProperty(node: ESTree.StringLiteral | ESTree.TemplateLiteral) {
  let property = "";
  for (let parent = node.parent; parent.type !== "Program"; parent = parent.parent) {
    if (parent.type === "Property" && !property) {
      const { key } = parent;
      if (key === node) return null;
      if (!parent.computed && key.type === "Identifier") property = key.name;
      if (key.type === "Literal" && typeof key.value === "string") property = key.value;
    }
    if (parent.type === "JSXAttribute" && parent.name.type === "JSXIdentifier") {
      const name = parent.name.name;
      if (classAttributes.has(name)) return "className";
      if (name === "style") return property.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      return /^(?:color|fill|stroke|stopColor|floodColor|lightingColor)$/.test(name) ? "color" : null;
    }
    if (parent.type === "CallExpression" && parent.callee.type === "Identifier" && parent.callee.name === "clsx") {
      return "className";
    }
    if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier" && parent.id.name.endsWith("Classes")) {
      return "className";
    }
  }
  return null;
}

export function rawColors(context: Context): Visitor {
  const check = (node: ESTree.StringLiteral | ESTree.TemplateLiteral, value: string) => {
    const property = styleProperty(node);
    if (!property) return;
    if (property === "className" ? hasRawClassColor(value) : hasRawColor(value, property)) {
      context.report({ node, message });
    }
  };
  return {
    Literal(node) {
      if (typeof node.value === "string") check(node, node.value);
    },
    TemplateLiteral(node) {
      check(node, node.quasis.map(({ value }) => value.cooked ?? value.raw).join("var(--dynamic-value)"));
    },
  };
}

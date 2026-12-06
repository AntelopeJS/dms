/**
 * @typedef {import("eslint").AST.SourceLocation} SourceLocation
 * @typedef {{ range?: [number, number], loc?: SourceLocation | null }} Spanned
 * What the rules read of a `vue-eslint-parser` node.
 * @typedef {Spanned & { value: string }} TemplateText
 * @typedef {Spanned & { expression: import("./style-expressions.mjs").StyleNode, references?: { id: object, variable: object | null }[] }} TemplateContainer
 * @typedef {Spanned & { directive: false, key: { name: string, rawName: string }, value: TemplateText | null, parent?: { parent?: { name: string, rawName: string } } }} TemplateAttribute
 * @typedef {Spanned & { directive: true, key: { name: { name: string }, argument: { type: string, name?: string } | null }, value: TemplateContainer | null }} TemplateDirective
 * @typedef {Spanned & { namespace: string, name: string, rawName: string, startTag: Spanned & { attributes: (TemplateAttribute | TemplateDirective)[] } }} TemplateElement
 * @typedef {Spanned & { type: string, name: string, range: [number, number], startTag: { range: [number, number], attributes: (TemplateAttribute | TemplateDirective)[] }, endTag: { range: [number, number] } | null }} TemplateBlock
 * @typedef {{ defineTemplateBodyVisitor: (template: object, script: import("eslint").Rule.RuleListener) => import("eslint").Rule.RuleListener, getDocumentFragment?: () => { children: TemplateBlock[] } | null }} TemplateServices
 */

export {};

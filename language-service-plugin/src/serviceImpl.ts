import type * as ts from "typescript/lib/tsserverlibrary";
import { createCustomService } from "./rpc/registerCustomService";
import { CustomizedLanguageService, VariableDeclaration, VariableReference, InputOutputVariables } from "./api";

export function createServiceImpl(
    typescript: typeof ts,
    languageService: ts.LanguageService
): ReturnType<typeof createCustomService<CustomizedLanguageService>> {
    return createCustomService<CustomizedLanguageService>({
        getVariableDeclarationsInRange: ({ fileName, position, endPosition }) => {
            const program = languageService.getProgram();
            if (!program) {
                return [];
            }

            const sourceFile = program.getSourceFile(fileName);
            if (!sourceFile) {
                return [];
            }

            const declarations: VariableDeclaration[] = [];

            function visit(node: ts.Node) {
                // Check if node is within the specified range
                if (node.pos > endPosition || node.end < position) {
                    return;
                }

                // Check for variable declarations
                if (typescript.isVariableDeclaration(node)) {
                    const typeChecker = program.getTypeChecker();
                    const type = typeChecker.getTypeAtLocation(node);
                    const typeString = typeChecker.typeToString(type);

                    declarations.push({
                        name: node.name.getText(sourceFile),
                        kind: 'variable',
                        start: node.getStart(sourceFile),
                        end: node.getEnd(),
                        type: typeString
                    });
                }
                // Check for parameter declarations
                else if (typescript.isParameter(node)) {
                    const typeChecker = program.getTypeChecker();
                    const type = typeChecker.getTypeAtLocation(node);
                    const typeString = typeChecker.typeToString(type);

                    declarations.push({
                        name: node.name?.getText(sourceFile) || '',
                        kind: 'parameter',
                        start: node.getStart(sourceFile),
                        end: node.getEnd(),
                        type: typeString
                    });
                }
                // Check for function declarations
                else if (typescript.isFunctionDeclaration(node) && node.name) {
                    declarations.push({
                        name: node.name.getText(sourceFile),
                        kind: 'function',
                        start: node.getStart(sourceFile),
                        end: node.getEnd()
                    });
                }
                // Check for class declarations
                else if (typescript.isClassDeclaration(node) && node.name) {
                    declarations.push({
                        name: node.name.getText(sourceFile),
                        kind: 'class',
                        start: node.getStart(sourceFile),
                        end: node.getEnd()
                    });
                }

                typescript.forEachChild(node, visit);
            }

            visit(sourceFile);
            return declarations;
        },

        getInputOutputVariables: ({ fileName, position, endPosition }) => {
            const program = languageService.getProgram();
            if (!program) {
                return { inputs: [], outputs: [] };
            }

            const sourceFile = program.getSourceFile(fileName);
            if (!sourceFile) {
                return { inputs: [], outputs: [] };
            }

            const typeChecker = program.getTypeChecker();
            
            // Track declarations inside the selection
            const declarationsInside = new Map<string, { node: ts.Node, symbol: ts.Symbol }>();
            
            // Track identifiers used inside the selection
            const identifiersUsedInside = new Map<string, ts.Identifier[]>();
            
            // Track identifiers used outside the selection
            const identifiersUsedOutside = new Map<string, ts.Identifier[]>();

            // First pass: collect declarations inside the selection
            function collectDeclarationsInside(node: ts.Node) {
                if (node.pos > endPosition || node.end < position) {
                    return;
                }

                // Check for various declaration types
                if (typescript.isVariableDeclaration(node) && typescript.isIdentifier(node.name)) {
                    const symbol = typeChecker.getSymbolAtLocation(node.name);
                    if (symbol) {
                        declarationsInside.set(node.name.text, { node: node.name, symbol });
                    }
                } else if (typescript.isFunctionDeclaration(node) && node.name) {
                    const symbol = typeChecker.getSymbolAtLocation(node.name);
                    if (symbol) {
                        declarationsInside.set(node.name.text, { node: node.name, symbol });
                    }
                } else if (typescript.isClassDeclaration(node) && node.name) {
                    const symbol = typeChecker.getSymbolAtLocation(node.name);
                    if (symbol) {
                        declarationsInside.set(node.name.text, { node: node.name, symbol });
                    }
                } else if (typescript.isParameter(node) && typescript.isIdentifier(node.name)) {
                    const symbol = typeChecker.getSymbolAtLocation(node.name);
                    if (symbol) {
                        declarationsInside.set(node.name.text, { node: node.name, symbol });
                    }
                }

                typescript.forEachChild(node, collectDeclarationsInside);
            }

            // Second pass: collect identifier usages inside the selection
            function collectUsagesInside(node: ts.Node) {
                if (node.pos > endPosition || node.end < position) {
                    return;
                }

                if (typescript.isIdentifier(node)) {
                    // Skip if this is a declaration itself
                    const parent = node.parent;
                    const isDeclaration = 
                        (typescript.isVariableDeclaration(parent) && parent.name === node) ||
                        (typescript.isFunctionDeclaration(parent) && parent.name === node) ||
                        (typescript.isClassDeclaration(parent) && parent.name === node) ||
                        (typescript.isParameter(parent) && parent.name === node) ||
                        typescript.isPropertyDeclaration(parent) ||
                        typescript.isMethodDeclaration(parent);

                    if (!isDeclaration) {
                        const name = node.text;
                        if (!identifiersUsedInside.has(name)) {
                            identifiersUsedInside.set(name, []);
                        }
                        identifiersUsedInside.get(name)!.push(node);
                    }
                }

                typescript.forEachChild(node, collectUsagesInside);
            }

            // Third pass: collect identifier usages outside the selection
            function collectUsagesOutside(node: ts.Node) {
                // Skip nodes inside the selection
                if (node.pos >= position && node.end <= endPosition) {
                    return;
                }

                if (typescript.isIdentifier(node)) {
                    const parent = node.parent;
                    const isDeclaration = 
                        (typescript.isVariableDeclaration(parent) && parent.name === node) ||
                        (typescript.isFunctionDeclaration(parent) && parent.name === node) ||
                        (typescript.isClassDeclaration(parent) && parent.name === node) ||
                        (typescript.isParameter(parent) && parent.name === node) ||
                        typescript.isPropertyDeclaration(parent) ||
                        typescript.isMethodDeclaration(parent);

                    if (!isDeclaration) {
                        const name = node.text;
                        if (!identifiersUsedOutside.has(name)) {
                            identifiersUsedOutside.set(name, []);
                        }
                        identifiersUsedOutside.get(name)!.push(node);
                    }
                }

                typescript.forEachChild(node, collectUsagesOutside);
            }

            // Execute the passes
            collectDeclarationsInside(sourceFile);
            collectUsagesInside(sourceFile);
            collectUsagesOutside(sourceFile);

            const inputs: VariableReference[] = [];
            const outputs: VariableReference[] = [];

            // Find inputs: identifiers used inside but declared outside
            for (const [name, identifiers] of identifiersUsedInside.entries()) {
                // Skip if declared inside
                if (declarationsInside.has(name)) {
                    continue;
                }

                // Check if any of these identifiers refer to a symbol declared outside
                for (const identifier of identifiers) {
                    const symbol = typeChecker.getSymbolAtLocation(identifier);
                    if (symbol) {
                        const declarations = symbol.getDeclarations();
                        if (declarations && declarations.length > 0) {
                            const declPos = declarations[0].getStart(sourceFile);
                            // Declaration is outside the selection
                            if (declPos < position || declPos > endPosition) {
                                inputs.push({
                                    name: identifier.text,
                                    start: identifier.getStart(sourceFile),
                                    end: identifier.getEnd()
                                });
                            }
                        }
                    }
                }
            }

            // Find outputs: declarations inside that are used outside
            for (const [name, { node, symbol }] of declarationsInside.entries()) {
                const usagesOutside = identifiersUsedOutside.get(name);
                if (usagesOutside && usagesOutside.length > 0) {
                    // Check if any of these usages actually refer to our symbol
                    for (const usage of usagesOutside) {
                        const usageSymbol = typeChecker.getSymbolAtLocation(usage);
                        if (usageSymbol === symbol) {
                            outputs.push({
                                name: name,
                                start: node.getStart(sourceFile),
                                end: node.getEnd()
                            });
                            break; // Only add once per declaration
                        }
                    }
                }
            }

            return { inputs, outputs };
        }
    });
}

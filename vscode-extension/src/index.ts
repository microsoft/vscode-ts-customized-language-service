import { ExtensionContext, commands, window, TextEditorDecorationType, Range } from "vscode";
import { createTsLspCustomServiceClient } from "./createTsLspCustomServiceClient";
import type { CustomizedLanguageService, CustomizedLanguageServiceId } from "../../language-service-plugin/src/api";

export class Extension {
	private client: ReturnType<typeof createTsLspCustomServiceClient<CustomizedLanguageService>>;
	private dataFlowModeActive: boolean = false;
	private inputDecorationType: TextEditorDecorationType;
	private outputDecorationType: TextEditorDecorationType;
	private currentRange: Range | null = null;

	constructor(context: ExtensionContext) {
		const id: CustomizedLanguageServiceId = "tsCustomizedLanguageService";
		this.client = createTsLspCustomServiceClient<CustomizedLanguageService>(id);

		// Create decoration types
		this.inputDecorationType = window.createTextEditorDecorationType({
			backgroundColor: 'rgba(255, 0, 0, 0.3)',
			border: '1px solid rgba(255, 0, 0, 0.5)'
		});

		this.outputDecorationType = window.createTextEditorDecorationType({
			backgroundColor: 'rgba(0, 255, 0, 0.3)',
			border: '1px solid rgba(0, 255, 0, 0.5)'
		});

		// Register command to query variable declarations in selection
		context.subscriptions.push(
			commands.registerCommand('tsCustomized.getVariableDeclarationsInRange', async () => {
				const editor = window.activeTextEditor;
				if (!editor) {
					window.showInformationMessage('No active editor');
					return;
				}

				const document = editor.document;
				const selection = editor.selection;

				if (selection.isEmpty) {
					window.showInformationMessage('Please select a range of code');
					return;
				}

				try {
					const result = await this.client.getVariableDeclarationsInRange({
						uri: document.uri,
						position: selection.start,
						endPosition: selection.end
					});

					if (result && result.length > 0) {
						const output = result.map(decl =>
							`${decl.kind}: ${decl.name}${decl.type ? ` (${decl.type})` : ''} [${decl.start}-${decl.end}]`
						).join('\n');

						window.showInformationMessage(`Found ${result.length} declaration(s):\n${output}`, { modal: true });
					} else {
						window.showInformationMessage('No variable declarations found in the selected range');
					}
				} catch (error) {
					window.showErrorMessage(`Error: ${error}`);
				}
			})
		);

		// Register command to toggle data flow mode
		context.subscriptions.push(
			commands.registerCommand('tsCustomized.toggleDataFlowMode', async () => {
				const editor = window.activeTextEditor;
				if (!editor) {
					window.showInformationMessage('No active editor');
					return;
				}

				if (this.dataFlowModeActive) {
					// Turn off
					this.dataFlowModeActive = false;
					this.currentRange = null;
					this.clearDecorations();
					window.showInformationMessage('Data flow mode: OFF');
				} else {
					// Turn on
					const selection = editor.selection;
					if (selection.isEmpty) {
						window.showInformationMessage('Please select a range of code first');
						return;
					}

					this.dataFlowModeActive = true;
					this.currentRange = new Range(selection.start, selection.end);
					await this.updateDecorations();
					window.showInformationMessage('Data flow mode: ON (Red=inputs, Green=outputs)');
				}
			})
		);

		// Listen to selection changes
		context.subscriptions.push(
			window.onDidChangeTextEditorSelection(async (event) => {
				if (this.dataFlowModeActive && event.textEditor === window.activeTextEditor) {
					const selection = event.selections[0];
					if (!selection.isEmpty) {
						this.currentRange = new Range(selection.start, selection.end);
						await this.updateDecorations();
					}
				}
			})
		);

		// Listen to text changes to update decorations
		context.subscriptions.push(
			window.onDidChangeActiveTextEditor(() => {
				if (this.dataFlowModeActive) {
					this.clearDecorations();
				}
			})
		);
	}

	private async updateDecorations() {
		const editor = window.activeTextEditor;
		if (!editor || !this.currentRange) {
			return;
		}

		try {
			const result = await this.client.getInputOutputVariables({
				uri: editor.document.uri,
				position: this.currentRange.start,
				endPosition: this.currentRange.end
			});

			// Convert positions to ranges for decorations
			const inputRanges = result.inputs.map(input => {
				const startPos = editor.document.positionAt(input.start);
				const endPos = editor.document.positionAt(input.end);
				return new Range(startPos, endPos);
			});

			const outputRanges = result.outputs.map(output => {
				const startPos = editor.document.positionAt(output.start);
				const endPos = editor.document.positionAt(output.end);
				return new Range(startPos, endPos);
			});

			editor.setDecorations(this.inputDecorationType, inputRanges);
			editor.setDecorations(this.outputDecorationType, outputRanges);
		} catch (error) {
			window.showErrorMessage(`Error updating decorations: ${error}`);
		}
	}

	private clearDecorations() {
		const editor = window.activeTextEditor;
		if (editor) {
			editor.setDecorations(this.inputDecorationType, []);
			editor.setDecorations(this.outputDecorationType, []);
		}
	}

	dispose(): void {
		this.inputDecorationType.dispose();
		this.outputDecorationType.dispose();
	}
}

export function activate(context: ExtensionContext) {
	context.subscriptions.push(new Extension(context));
}

export function deactivate() { }

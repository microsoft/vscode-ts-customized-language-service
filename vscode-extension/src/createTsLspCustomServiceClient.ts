import { Uri, Position, commands } from "vscode";
import type { ServiceDescription, ServiceToAsyncObj, IRequestMessage } from "../../language-service-plugin/src/rpc/service";

export function createTsLspCustomServiceClient<TService extends ServiceDescription>(
    id: string
): ServiceToAsyncObj<TService, { uri: Uri; position: Position; endPosition?: Position }> {
    const tsCommandId = '_handleRpc' + id;

    return new Proxy({}, {
        get: (target, prop, receiver) => {
            return async (args: { uri: Uri; position: Position; endPosition?: Position } & any) => {
                const request: IRequestMessage & {
                    file: any;
                    position: { line: number, char: number };
                    endPosition?: { line: number, char: number };
                } = {
                    method: prop.toString(),
                    args: args,
                    file: args.uri,
                    position: { line: args.position.line, char: args.position.character },
                };

                if (args.endPosition) {
                    request.endPosition = {
                        line: args.endPosition.line,
                        char: args.endPosition.character
                    };
                }

                const result: { body: { result: unknown } } = await commands.executeCommand(
                    'typescript.tsserverRequest',
                    tsCommandId,
                    request
                );
                return result.body.result;
            };
        }
    }) as any;
}

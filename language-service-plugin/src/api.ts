import { CreateServicesDescription } from "./rpc/service";

export type CustomizedLanguageServiceId = "tsCustomizedLanguageService";

export interface VariableDeclaration {
    name: string;
    kind: string;
    start: number;
    end: number;
    type?: string;
}

export interface VariableReference {
    name: string;
    start: number;
    end: number;
}

export interface InputOutputVariables {
    inputs: VariableReference[];   // Variables used inside but declared outside
    outputs: VariableReference[];  // Variables declared inside but used outside
}

export type CustomizedLanguageService = CreateServicesDescription<{
    getVariableDeclarationsInRange: {
        request: {
            endPosition: number;
        };
        response: VariableDeclaration[];
    };
    getInputOutputVariables: {
        request: {
            endPosition: number;
        };
        response: InputOutputVariables;
    };
}>;

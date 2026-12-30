import type * as ts from "typescript/lib/tsserverlibrary";
import { decorateLanguageService } from "./decorateLanguageService";
import { registerCustomService } from "./rpc/registerCustomService";
import { createServiceImpl } from "./serviceImpl";
import { CustomizedLanguageServiceId } from "./api";

export default function init(modules: { typescript: typeof ts }) {
	return {
		create(info: ts.server.PluginCreateInfo): ts.LanguageService {
			const id: CustomizedLanguageServiceId = "tsCustomizedLanguageService";
			registerCustomService(id, info, createServiceImpl(modules.typescript, info.languageService));
			return decorateLanguageService(modules.typescript, info.languageService);
		},
	};
};

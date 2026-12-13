import { Tool } from '../../types/tool.js';
import { createApplyPatchTool } from './apply-patch.js';
import { createFileExistsTool } from './file-exists.js';
import { createGetFileInfoTool } from './get-file-info.js';
import { createListDirectoryTool } from './list-directory.js';
import { createReadFileTool } from './read-file.js';
import { createRunCommandTool } from './run-command.js';
import { createSearchFilesTool } from './search-files.js';
import { createSearchTextTool } from './search-text.js';
import { createWriteFileTool } from './write-file.js';

export * from './apply-patch.js';
export * from './file-exists.js';
export * from './get-file-info.js';
export * from './list-directory.js';
export * from './read-file.js';
export * from './run-command.js';
export * from './search-files.js';
export * from './search-text.js';
export * from './write-file.js';

export function createBuiltinTools(): Tool[] {
  return [
    createReadFileTool(),
    createWriteFileTool(),
    createApplyPatchTool(),
    createFileExistsTool(),
    createGetFileInfoTool(),
    createListDirectoryTool(),
    createSearchFilesTool(),
    createSearchTextTool(),
    createRunCommandTool(),
  ];
}

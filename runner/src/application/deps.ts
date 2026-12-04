import type { FactoryConfig } from '../domain/config';
import type {
  AgentRunner,
  ContextSource,
  IssueTracker,
  Lock,
  PauseSwitch,
  PromptStore,
  RiskAssessor,
  Workspace,
} from '../domain/interfaces';

export interface Deps {
  config: FactoryConfig;
  tracker: IssueTracker;
  agent: AgentRunner;
  workspace: Workspace;
  lock: Lock;
  pause: PauseSwitch;
  risk: RiskAssessor;
  prompts: PromptStore;
  context: ContextSource;
  // Root of the operations repository; agents read it for brain/ and docs/.
  opsRoot: string;
  now(): string;
  log(message: string): void;
}

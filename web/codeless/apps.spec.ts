/**
 * Real open-source applications, one folder each under apps/ (see defineAppTests).
 * Every flow is tagged with @<folder> so CI can run one app: --grep @gitea
 */
import { defineAppTests } from './define';
import { APPS_DIR } from './steps';

defineAppTests({ dir: APPS_DIR });

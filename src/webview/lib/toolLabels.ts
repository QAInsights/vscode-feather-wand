const TOOL_TYPES: Record<string, string> = {
  Arguments: 'User Defined Variables',
  Assertion: 'Response Assertion',
  AuthManager: 'HTTP Authorization Manager',
  CacheManager: 'HTTP Cache Manager',
  ConfigTestElement: 'HTTP Request Defaults',
  CookieManager: 'HTTP Cookie Manager',
  CSVDataSet: 'CSV Data Set',
  GenericController: 'Simple Controller',
  GraphQLHTTPSampler: 'GraphQL HTTP Request',
  HeaderManager: 'HTTP Header Manager',
  HttpTestSample: 'HTTP Request',
  HTTPSamplerProxy: 'HTTP Request',
  JSONPathAssertion: 'JSON Assertion',
  JSONPostProcessor: 'JSON Extractor',
  RegexExtractor: 'Regular Expression Extractor',
  ResponseAssertion: 'Response Assertion',
  TestPlan: 'Test Plan',
  ThreadGroup: 'Thread Group',
  TransactionController: 'Transaction Controller',
};

const PROPERTY_LABELS: Record<string, string> = {
  'Arguments.arguments': 'Arguments',
  'HTTPSampler.domain': 'Server',
  'HTTPSampler.path': 'Path',
  'HTTPSampler.method': 'Method',
  'HTTPSampler.port': 'Port',
  'HTTPSampler.protocol': 'Protocol',
  'HTTPSampler.contentEncoding': 'Content encoding',
  'HTTPSampler.follow_redirects': 'Follow redirects',
  'HTTPSampler.postBodyRaw': 'Send raw body',
  'HTTPSampler.use_keepalive': 'Keep-alive',
  'HTTPSampler.connect_timeout': 'Connect timeout',
  'HTTPSampler.response_timeout': 'Response timeout',
  'ThreadGroup.num_threads': 'Number of threads',
  'ThreadGroup.ramp_time': 'Ramp-up (s)',
  'ThreadGroup.duration': 'Duration (s)',
  'ThreadGroup.delay': 'Startup delay (s)',
  'ThreadGroup.scheduler': 'Scheduler',
  'ThreadGroup.same_user_on_next_iteration': 'Same user on next iteration',
  'LoopController.loops': 'Loop count',
  'LoopController.continue_forever': 'Continue forever',
  'ConstantTimer.delay': 'Delay (ms)',
  'Asserion.test_strings': 'Patterns to test',
  'Assertion.test_field': 'Field to test',
  'Assertion.test_type': 'Match type',
  'Assertion.response_data': 'Response body',
  'Assertion.response_code': 'Response code',
  'Assertion.response_message': 'Response message',
  'Assertion.request_data': 'Request body',
  'Assertion.request_headers': 'Request headers',
  'Assertion.response_headers': 'Response headers',
  'DurationAssertion.duration': 'Duration (ms)',
  'SizeAssertion.size': 'Size (bytes)',
  'SizeAssertion.operator': 'Operator',
  'SizeAssertion.response_network_size': 'Response network size',
  'SizeAssertion.response_headers': 'Response headers',
  'SizeAssertion.response_data': 'Response body',
  'SizeAssertion.response_code': 'Response code',
  'SizeAssertion.response_message': 'Response message',
  'HeaderManager.headers': 'Headers',
  'CookieManager.clearEachIteration': 'Clear each iteration',
  'RegexExtractor.refname': 'Variable name',
  'RegexExtractor.regex': 'Regular expression',
  'RegexExtractor.template': 'Template',
  'RegexExtractor.match_number': 'Match number',
  'RegexExtractor.default': 'Default value',
  'JSONPostProcessor.referenceNames': 'Variable names',
  'JSONPostProcessor.jsonPathExprs': 'JSON path',
  'JSONPostProcessor.match_numbers': 'Match numbers',
  'JSONPostProcessor.defaultValues': 'Default values',
  'TestElement.name': 'Name',
  'TestElement.enabled': 'Enabled',
  'TestPlan.comments': 'Comments',
};

interface PlanNameNode {
  id: string;
  name: string;
  type: string;
  children: PlanNameNode[];
}

export function buildElementNames(root: PlanNameNode | null | undefined): Map<string, string> {
  const elements: Array<{ id: string; name: string; parentName?: string }> = [];
  const visit = (node: PlanNameNode, parentName?: string) => {
    const name = node.name || node.type;
    if (node.id) elements.push({ id: node.id, name, parentName });
    node.children.forEach((child) => visit(child, name));
  };
  if (root) visit(root);

  const nameCounts = new Map<string, number>();
  for (const element of elements) {
    nameCounts.set(element.name, (nameCounts.get(element.name) ?? 0) + 1);
  }

  const names = new Map<string, string>();
  for (const element of elements) {
    const name =
      (nameCounts.get(element.name) ?? 0) > 1 && element.parentName
        ? `${element.name} (in ${element.parentName})`
        : element.name;
    names.set(element.id, name);
  }
  return names;
}

const sentenceCase = (value: string): string => {
  const words = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Run tool';
};

const shortText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const text = String(value)
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .replace(/(\b[A-Za-z][A-Za-z0-9+.-]*:\/\/)[^/\s]+@/g, '$1***@')
    .replace(/(\b[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s?#]+)\?[^\s]*/g, '$1?***')
    .replace(/((?:token|session|sid|csrf|xsrf|cookie|auth|password|passwd|secret|api[_-]?key)[^:=,;&\s]{0,64}\s*[:=]\s*)[^&,;\s]+/gi, '$1***')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer ***')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '***');
  return text.length <= 60 ? text : `${text.slice(0, 60)}…`;
};

const argumentText = (args: Record<string, unknown> | undefined, ...keys: string[]): string => {
  if (!args) return '';
  for (const key of keys) {
    const value = shortText(args[key]);
    if (value) return value;
  }
  return '';
};

const elementName = (
  args: Record<string, unknown> | undefined,
  key: string,
  resolveName?: (id: string) => string | undefined,
): string => {
  const id = argumentText(args, key);
  const resolved = id ? shortText(resolveName?.(id)) : '';
  return resolved || 'this element';
};

const elementType = (value: string): string => {
  if (!value) return 'element';
  const type = value.split('.').pop() ?? '';
  return TOOL_TYPES[type] ?? sentenceCase(type.replace(/Proxy$/, ''));
};

const propertyName = (args: Record<string, unknown> | undefined): string =>
  argumentText(args, 'property', 'property_name');

const isSensitiveProperty = (name: string): boolean =>
  /token|session|sid|csrf|xsrf|cookie|auth|password|passwd|secret|api[_-]?key/i.test(name);

export function describeTool(
  name: string,
  args: Record<string, unknown> | undefined,
  resolveName?: (id: string) => string | undefined,
): string {
  const target = elementName(args, 'element_id', resolveName);
  switch (name) {
    case 'get_tree_state':
      return 'Inspect test plan tree';
    case 'get_element_details':
      return `Inspect ${target}`;
    case 'add_element': {
      const type = elementType(argumentText(args, 'element_type')) || 'element';
      const label = argumentText(args, 'name');
      const parentId = argumentText(args, 'parent_id');
      const parentName = parentId ? shortText(resolveName?.(parentId)) || 'this element' : '';
      return `Add ${type}${label ? ` '${label}'` : ''}${parentName ? ` under ${parentName}` : ''}`;
    }
    case 'update_element_property':
    case 'set_property_list':
    case 'set_structured_property_list': {
      const property = propertyName(args);
      const label = property ? propertyLabel(property) : 'property';
      const rawValue = args?.value;
      const value = isSensitiveProperty(property) ? '' : shortText(rawValue);
      return `Update ${label}${value && value.length <= 40 ? ` = ${value}` : ''}${argumentText(args, 'element_id') ? ` on ${target}` : ''}`;
    }
    case 'delete_element':
      return `Delete ${target}`;
    case 'move_element': {
      const parentId = argumentText(args, 'new_parent_id');
      const parentName = parentId ? shortText(resolveName?.(parentId)) || 'this element' : '';
      return `Move ${target}${parentName ? ` under ${parentName}` : ''}`;
    }
    case 'duplicate_element':
      return `Duplicate ${target}`;
    case 'toggle_element':
      return `Toggle ${target}`;
    case 'run_test':
      return 'Run test plan';
    case 'save_plan':
      return 'Save test plan';
    case 'open_plan': {
      const path = argumentText(args, 'file_path');
      return `Open test plan${path ? ` ${path}` : ''}`;
    }
    case 'import_plan_content':
      return 'Import JMX test plan';
    case 'import_requests': {
      const file = argumentText(args, 'file');
      return `Import requests${file ? ` from ${file}` : ''}`;
    }
    case 'find_correlation_candidates':
      return 'Scan for dynamic correlation values';
    case 'apply_correlation':
      return 'Apply correlation extractors';
    case 'parameterize_values':
      return `Parameterize ${target}`;
    case 'expand_tools':
      return 'Load additional tools';
    case 'ask_user':
      return 'Ask the user';
    default: {
      const toolName = sentenceCase(name.split('.').pop() ?? '');
      const id = argumentText(args, 'element_id');
      return `${toolName}${id ? ` (${target})` : ''}`;
    }
  }
}

export function toolVerb(name: string): string {
  return sentenceCase(name.split('.').pop() ?? '').split(' ')[0];
}

export function isDangerousTool(name: string): boolean {
  return name === 'delete_element' || name === 'import_plan_content' || name === 'open_plan';
}

export function propertyLabel(name: string): string {
  const key = name.trim();
  const override = PROPERTY_LABELS[key];
  if (override) return override;
  return sentenceCase(key.slice(key.lastIndexOf('.') + 1));
}

export function endsWithQuestion(text: string): boolean {
  const withoutTrailingMarkdown = text.trim().replace(/[\s*_`~]+$/g, '').trimEnd();
  return withoutTrailingMarkdown.endsWith('?');
}

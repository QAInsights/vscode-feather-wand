import { describe, expect, it } from 'vitest';
import {
  buildElementNames,
  describeTool,
  endsWithQuestion,
  isDangerousTool,
  propertyLabel,
  toolVerb,
} from '../src/webview/lib/toolLabels';

describe('buildElementNames', () => {
  it('disambiguates duplicate names using the parent label and keeps unique names plain', () => {
    const names = buildElementNames({
      id: 'root',
      name: 'Test Plan',
      type: 'TestPlan',
      children: [
        {
          id: 'first-group',
          name: 'Checkout',
          type: 'ThreadGroup',
          children: [
            { id: 'first-request', name: 'Login', type: 'HTTPSamplerProxy', children: [] },
            { id: 'unique', name: 'Logout', type: 'HTTPSamplerProxy', children: [] },
          ],
        },
        {
          id: 'second-group',
          name: 'Accounts',
          type: 'ThreadGroup',
          children: [
            { id: 'second-request', name: 'Login', type: 'HTTPSamplerProxy', children: [] },
          ],
        },
      ],
    });

    expect(names.get('root')).toBe('Test Plan');
    expect(names.get('first-request')).toBe('Login (in Checkout)');
    expect(names.get('second-request')).toBe('Login (in Accounts)');
    expect(names.get('unique')).toBe('Logout');
  });

  it('uses the parent type when its name is empty and leaves a parentless duplicate plain', () => {
    const names = buildElementNames({
      id: 'root',
      name: 'Shared',
      type: 'TestPlan',
      children: [
        {
          id: 'parent',
          name: '',
          type: 'ThreadGroup',
          children: [
            { id: 'nested', name: 'Shared', type: 'HTTPSamplerProxy', children: [] },
          ],
        },
      ],
    });

    expect(names.get('root')).toBe('Shared');
    expect(names.get('nested')).toBe('Shared (in ThreadGroup)');
  });
});

describe('describeTool', () => {
  const planNames: Record<string, string> = { plan: 'Test Plan', sampler: 'Login request' };
  const names = (id: string) => planNames[id];

  it('describes the tree and resolves or falls back for element ids', () => {
    expect(describeTool('get_tree_state', undefined)).toBe('Inspect test plan tree');
    expect(describeTool('get_element_details', { element_id: 'sampler' }, names)).toBe('Inspect Login request');
    expect(describeTool('delete_element', { element_id: 'missing' }, names)).toBe('Delete this element');
  });

  it('describes additions and property updates', () => {
    expect(
      describeTool(
        'add_element',
        { element_type: 'HTTPSamplerProxy', name: 'Login', parent_id: 'plan' },
        names,
      ),
    ).toBe("Add HTTP Request 'Login' under Test Plan");
    expect(
      describeTool(
        'update_element_property',
        { element_id: 'sampler', property: 'HTTPSampler.path', value: '/login' },
        names,
      ),
    ).toBe('Update Path = /login on Login request');
    expect(
      describeTool(
        'update_element_property',
        { element_id: 'sampler', property: 'ThreadGroup.api_key', value: 'secret-token' },
        names,
      ),
    ).toBe('Update Api key on Login request');
  });

  it('describes every other known tool without the arrow prefix', () => {
    const cases: Array<[string, Record<string, unknown> | undefined, string]> = [
      ['move_element', { element_id: 'sampler', new_parent_id: 'plan' }, 'Move Login request under Test Plan'],
      ['duplicate_element', { element_id: 'sampler' }, 'Duplicate Login request'],
      ['toggle_element', { element_id: 'sampler' }, 'Toggle Login request'],
      ['run_test', undefined, 'Run test plan'],
      ['save_plan', undefined, 'Save test plan'],
      ['open_plan', { file_path: 'plan.jmx' }, 'Open test plan plan.jmx'],
      ['import_plan_content', undefined, 'Import JMX test plan'],
      ['import_requests', { file: 'requests.har' }, 'Import requests from requests.har'],
      ['find_correlation_candidates', undefined, 'Scan for dynamic correlation values'],
      ['apply_correlation', undefined, 'Apply correlation extractors'],
      ['parameterize_values', { element_id: 'sampler' }, 'Parameterize Login request'],
      ['expand_tools', undefined, 'Load additional tools'],
      ['ask_user', undefined, 'Ask the user'],
    ];
    for (const [name, args, expected] of cases) {
      expect(describeTool(name, args, names)).toBe(expected);
    }
  });

  it('sentence-cases unknown tools', () => {
    expect(describeTool('edit_plan', undefined)).toBe('Edit plan');
    expect(describeTool('custom_tool', { element_id: 'id' })).toBe('Custom tool (this element)');
  });
});

describe('toolVerb', () => {
  it.each([
    ['delete_element', 'Delete'],
    ['move_element', 'Move'],
    ['open_plan', 'Open'],
    ['import_requests', 'Import'],
    ['apply_correlation', 'Apply'],
    ['parameterize_values', 'Parameterize'],
  ])('returns %s verb for %s', (name, verb) => {
    expect(toolVerb(name)).toBe(verb);
  });
});

describe('isDangerousTool', () => {
  it('marks only destructive, import, and open-plan actions', () => {
    expect(isDangerousTool('delete_element')).toBe(true);
    expect(isDangerousTool('import_plan_content')).toBe(true);
    expect(isDangerousTool('open_plan')).toBe(true);
    expect(isDangerousTool('import_requests')).toBe(false);
    expect(isDangerousTool('move_element')).toBe(false);
  });
});

describe('propertyLabel', () => {
  it('uses labels for common JMeter properties', () => {
    const labels: Record<string, string> = {
      'HTTPSampler.domain': 'Server',
      'HTTPSampler.path': 'Path',
      'HTTPSampler.method': 'Method',
      'HTTPSampler.port': 'Port',
      'HTTPSampler.protocol': 'Protocol',
      'ThreadGroup.num_threads': 'Number of threads',
      'ThreadGroup.ramp_time': 'Ramp-up (s)',
      'LoopController.loops': 'Loop count',
      'ConstantTimer.delay': 'Delay (ms)',
      'Asserion.test_strings': 'Patterns to test',
      'Assertion.test_field': 'Field to test',
      'RegexExtractor.refname': 'Variable name',
      'RegexExtractor.regex': 'Regular expression',
      'JSONPostProcessor.referenceNames': 'Variable names',
      'JSONPostProcessor.jsonPathExprs': 'JSON path',
      'TestElement.name': 'Name',
      'TestElement.enabled': 'Enabled',
      'TestPlan.comments': 'Comments',
      'HTTPSampler.follow_redirects': 'Follow redirects',
      'ThreadGroup.duration': 'Duration (s)',
      'Assertion.response_code': 'Response code',
      'RegexExtractor.match_number': 'Match number',
      'JSONPostProcessor.defaultValues': 'Default values',
      'Arguments.arguments': 'Arguments',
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
    };
    for (const [name, label] of Object.entries(labels)) {
      expect(propertyLabel(name)).toBe(label);
    }
  });

  it('strips the class prefix and sentence-cases underscores and camelCase', () => {
    expect(propertyLabel('SomeClass.some_value')).toBe('Some value');
    expect(propertyLabel('SomeClass.someValue')).toBe('Some value');
  });
});

describe('endsWithQuestion', () => {
  it('checks the final sentence after trailing markdown and whitespace', () => {
    expect(endsWithQuestion('Should I run it?')).toBe(true);
    expect(endsWithQuestion('It is ready. What should I change?  **')).toBe(true);
    expect(endsWithQuestion('Can we continue? _')).toBe(true);
    expect(endsWithQuestion('Is it ready? Then start the test.')).toBe(false);
    expect(endsWithQuestion('This is a statement.')).toBe(false);
  });
});

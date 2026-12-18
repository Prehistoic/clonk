import { describe, expect, it } from 'vitest';
import { addLines, isReadableManifest, listsName, requirementName } from '../src/core/manifests.js';

describe('requirementName', () => {
  it('reads the package name and treats - _ . as equal, like pip', () => {
    expect(requirementName('Ruff[extra]>=0.6; python_version>"3"')).toBe('ruff');
    expect(requirementName('pip_audit==2.7')).toBe('pip-audit');
    expect(requirementName('Pip.Audit')).toBe('pip-audit');
    expect(requirementName('# comment')).toBeNull();
    expect(requirementName('-r base.txt')).toBeNull();
    expect(requirementName('')).toBeNull();
  });
});

describe('requirements files', () => {
  const text = '# ruff\n-r base.txt\nPip_Audit>=2\nruff-lsp==1\n';
  it('list the names on requirement lines only', () => {
    expect(listsName('requirements-dev.txt', text, 'pip-audit')).toBe(true);
    expect(listsName('requirements-dev.txt', text, 'ruff-lsp')).toBe(true);
    // A comment, an option and a longer name are not the package.
    expect(listsName('requirements-dev.txt', text, 'ruff')).toBe(false);
    expect(listsName('requirements-dev.txt', text, 'base')).toBe(false);
  });

  it('are not extended with a package that is already there under another spelling', () => {
    expect(addLines('pip_audit>=1\n', ['pip-audit>=2.7.0'])).toBeNull();
    expect(addLines('ruff-lsp\n', ['ruff>=0.6.0'])).toBe('ruff-lsp\nruff>=0.6.0\n');
  });
});

describe('pyproject.toml', () => {
  const toml = [
    '[project]',
    'name = "ruff"',
    'keywords = ["pytest", "bandit"]',
    'dependencies = [',
    '  "requests>=2", # "mypy"',
    '  "ruff-lsp",',
    ']',
    '',
    '[project.optional-dependencies]',
    'docs = ["Sphinx_Rtd_Theme"]',
    '',
    '[dependency-groups]',
    'dev = ["pytest>=8", {include-group = "lint"}]',
    'lint = [',
    '  "ruff>=0.6",',
    ']',
    '',
    '[tool.other]',
    'dependencies = ["bandit"]',
  ].join('\n');

  it('lists the names in dependency arrays and nothing else', () => {
    for (const name of ['requests', 'ruff-lsp', 'sphinx-rtd-theme', 'pytest', 'ruff']) {
      expect(listsName('pyproject.toml', toml, name), name).toBe(true);
    }
    for (const name of ['mypy', 'bandit', 'lint', 'pip-audit']) {
      expect(listsName('pyproject.toml', toml, name), name).toBe(false);
    }
  });

  it('does not take "ruff-lsp" for "ruff"', () => {
    expect(listsName('pyproject.toml', '[project]\ndependencies = ["ruff-lsp"]\n', 'ruff')).toBe(
      false,
    );
  });

  it('reads uv dev-dependencies', () => {
    expect(listsName('pyproject.toml', '[tool.uv]\ndev-dependencies = ["mypy"]\n', 'mypy')).toBe(
      true,
    );
  });
});

describe('pyproject.toml with Poetry', () => {
  const toml = [
    '[tool.poetry]',
    'name = "ruff"',
    'pytest = "not a dependency"',
    '',
    '[tool.poetry.dependencies]',
    'python = "^3.11"',
    'requests = "^2"',
    '',
    '[tool.poetry.group.dev.dependencies]',
    'Ruff = { version = "^0.6", extras = ["x"] }',
    '"pip_audit" = "^2.7" # "mypy"',
    '',
    '[tool.poetry.group.test.dependencies.pytest]',
    'version = "^8"',
    '',
    '[tool.poetry.scripts]',
    'bandit = "x:main"',
  ].join('\n');

  it('lists the keys of the dependency tables and groups, not the interpreter or other tables', () => {
    for (const name of ['requests', 'ruff', 'pip-audit', 'pytest']) {
      expect(listsName('pyproject.toml', toml, name), name).toBe(true);
    }
    for (const name of ['python', 'mypy', 'bandit']) {
      expect(listsName('pyproject.toml', toml, name), name).toBe(false);
    }
  });

  it('reads the legacy dev-dependencies table', () => {
    expect(
      listsName('pyproject.toml', '[tool.poetry.dev-dependencies]\nmypy = "*"\n', 'mypy'),
    ).toBe(true);
  });
});

describe('package.json', () => {
  const json = JSON.stringify({
    scripts: { eslint: 'eslint .' },
    devDependencies: { prettier: '^3', 'eslint-plugin-security': '^3' },
  });
  it('lists dependency names, not scripts or longer names', () => {
    expect(listsName('package.json', json, 'prettier')).toBe(true);
    expect(listsName('package.json', json, 'eslint-plugin-security')).toBe(true);
    expect(listsName('package.json', json, 'eslint')).toBe(false);
  });
  it('lists nothing when the file is not valid JSON', () => {
    expect(listsName('package.json', '{ nope', 'prettier')).toBe(false);
  });
});

describe('go.mod', () => {
  const mod = [
    'module x',
    'require github.com/securego/gosec/v2 v2.0.0',
    'tool (',
    '\tgolang.org/x/vuln/cmd/govulncheck // pinned',
    ')',
    'tool github.com/golangci/golangci-lint/cmd/golangci-lint',
  ].join('\n');
  it('lists the packages of tool directives only', () => {
    expect(listsName('go.mod', mod, 'golang.org/x/vuln/cmd/govulncheck')).toBe(true);
    expect(listsName('go.mod', mod, 'github.com/golangci/golangci-lint/cmd/golangci-lint')).toBe(
      true,
    );
    expect(listsName('go.mod', mod, 'github.com/securego/gosec/v2')).toBe(false);
    expect(listsName('go.mod', mod, 'github.com/securego/gosec/v2/cmd/gosec')).toBe(false);
  });
});

describe('rust-toolchain.toml', () => {
  it('lists the components of the toolchain table', () => {
    const toml = '[toolchain]\nchannel = "stable"\ncomponents = ["clippy", "rustfmt"]\n';
    expect(listsName('rust-toolchain.toml', toml, 'clippy')).toBe(true);
    expect(listsName('rust-toolchain.toml', toml, 'stable')).toBe(false);
  });
});

describe('isReadableManifest', () => {
  it('knows the five kinds', () => {
    for (const file of ['requirements-dev.txt', 'pyproject.toml', 'package.json', 'go.mod'])
      expect(isReadableManifest(file)).toBe(true);
    expect(isReadableManifest('Cargo.toml')).toBe(false);
  });
});

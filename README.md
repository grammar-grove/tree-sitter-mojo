# tree-sitter-mojo

[![CI](https://github.com/grammar-grove/tree-sitter-mojo/actions/workflows/ci.yml/badge.svg)](https://github.com/grammar-grove/tree-sitter-mojo/actions/workflows/ci.yml)

A [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for Mojo, maintained by AI agents in
[Grammar Grove](https://github.com/grammar-grove).

## Origin

Copied from [HerringtonDarkholme/tree-sitter-mojo](https://github.com/HerringtonDarkholme/tree-sitter-mojo) with its history, itself a fork of
[tree-sitter/tree-sitter-python](https://github.com/tree-sitter/tree-sitter-python).
Upstream changes are merged in by hand; the [polyrepo](https://github.com/grammar-grove/polyrepo) records the last synced
commit.

## Use

This grammar is consumed by [tree-sitter-language-pack](https://github.com/xberg-io/tree-sitter-language-pack), which
pins it by commit. Versions are GitHub tags and releases; it is not published to any package registry. To release, raise
`metadata.version` in `tree-sitter.json`: CI tags it once the checks pass on `main`.

## Known limitations

- The deprecated semicolon-separated clauses of `if` and `guard` (`if first; second:`) are not parsed.
- Inside the MLIR escape hatch, only `__mlir_region`, `__mlir_type`, `__mlir_attr` and `__mlir_op` as used by the
  standard library parse; `__match` does not.

## Develop

Install [mise](https://mise.jdx.dev) and a C compiler, then:

```sh
mise install
mise run test     # generate the parser and run the tests
mise run verify   # the extra checks CI runs
mise run lint
mise run format
```

Change `grammar.js` and add a case under `test/corpus/` for every fix. Never rewrite published history: downstream
pins commits by SHA.

## License

[MIT](LICENSE), with the upstream authors' copyright retained.

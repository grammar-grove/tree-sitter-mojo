; Mojo (`.mojo`). The grammar (HerringtonDarkholme/tree-sitter-mojo) extends tree-sitter-python
; with `struct` and `fn`. Tags structs (classes), the functions and methods in them and top-level
; `fn` and `def` functions, plus calls and `from ... import` modules.
;
; Mojo has no classes, so the Python `class` the grammar inherits is not tagged.

; A trait and the methods it requires
(trait_definition
  name: (identifier) @name) @definition.interface

(trait_definition
  body: (block
    (function_definition
      name: (identifier) @name) @definition.method))

; `fn norm(self) -> Float64:` and `@staticmethod fn origin()` in a struct body
(struct_definition
  body: (block
    [(function_definition
       name: (identifier) @name)
     (decorated_definition
       definition: (function_definition
         name: (identifier) @name))] @definition.method))

(struct_definition
  name: (identifier) @name) @definition.class

(function_definition
  name: (identifier) @name) @definition.function

; `from math import sqrt`
(import_from_statement
  module_name: (dotted_name
    (identifier) @name .)) @reference.module

(call
  function: [
      (identifier) @name
      (attribute
        attribute: (identifier) @name)
  ]) @reference.call

(union_definition
  name: (identifier) @name) @definition.class

(enum_definition
  name: (identifier) @name) @definition.enum

; `comptime Width = 8` and the older `alias`
(alias_statement
  name: (identifier) @name) @definition.constant

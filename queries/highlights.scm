; Later patterns win, so the catch-all comes first

(identifier) @variable

; Identifier naming conventions

((identifier) @constructor
 (#match? @constructor "^[A-Z]"))

((identifier) @constant
 (#match? @constant "^[A-Z][A-Z_]*$"))

; Builtin functions

((call
  function: (identifier) @function.builtin)
 (#match?
   @function.builtin
   "^(abs|all|any|ascii|bin|bool|breakpoint|bytearray|bytes|callable|chr|classmethod|compile|complex|delattr|dict|dir|divmod|enumerate|eval|exec|filter|float|format|frozenset|getattr|globals|hasattr|hash|help|hex|id|input|int|isinstance|issubclass|iter|len|list|locals|map|max|memoryview|min|next|object|oct|open|ord|pow|print|property|range|repr|reversed|round|set|setattr|slice|sorted|staticmethod|str|sum|super|tuple|type|vars|zip|__import__)$"))

; Function calls

(decorator) @function

(call
  function: (attribute attribute: (identifier) @function.method))
(call
  function: (identifier) @function)

; Function definitions

(function_definition
  name: (identifier) @function)

(attribute attribute: (identifier) @property)
(type (identifier) @type)

(struct_definition
  name: (identifier) @type)

(trait_definition
  name: (identifier) @type)

(alias_statement
  name: (identifier) @constant)

(union_definition
  name: (identifier) @type)

(enum_definition
  name: (identifier) @type)

(extension_definition
  name: (identifier) @type)

(inferred_member
  attribute: (identifier) @property)

; Effects of a function or function type
(function_effect
  [
    "abi"
    "capturing"
    "escaping"
    "thin"
    "unified"
    "register_passable"
    "__accesses"
  ] @keyword)

; Literals

[
  (none)
  (true)
  (false)
] @constant.builtin

[
  (integer)
  (float)
] @number

(comment) @comment
(string) @string
(escape_sequence) @escape

(interpolation
  "{" @punctuation.special
  "}" @punctuation.special) @embedded

[
  "-"
  "-="
  "!="
  "*"
  "**"
  "**="
  "*="
  "/"
  "//"
  "//="
  "/="
  "&"
  "%"
  "%="
  "^"
  "+"
  "->"
  "+="
  "<"
  "<<"
  "<="
  "<>"
  "="
  ":="
  "=="
  ">"
  ">="
  ">>"
  "|"
  "~"
  "and"
  "in"
  "is"
  "not"
  "or"
] @operator

[
  "as"
  "__as"
  "assert"
  "async"
  "await"
  "break"
  "class"
  "continue"
  "def"
  "del"
  "elif"
  "else"
  "except"
  "exec"
  "finally"
  "fn"
  "for"
  "from"
  "global"
  "if"
  "import"
  "lambda"
  "nonlocal"
  "pass"
  "print"
  "raise"
  "raises"
  "return"
  "struct"
  "trait"
  "alias"
  "var"
  "try"
  "while"
  "with"
  "yield"
  "match"
  "__match"
  "case"
  "comptime"
  "guard"
  "where"
  "union"
  "__union"
  "enum"
  "__enum"
  "imm"
  "ref"
  "__extension"
  "__mlir_region"
] @keyword

; Argument conventions are keywords only in front of a parameter; elsewhere the words are names
(argument_convention
  [
    "borrowed"
    "deinit"
    "inout"
    "mut"
    "out"
    "owned"
    "read"
    "ref"
    "var"
  ] @keyword)

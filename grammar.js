const PREC = {
  // this resolves a conflict between the usage of ':' in a lambda vs in a
  // typed parameter. In the case of a lambda, we don't allow typed parameters.
  lambda: -2,
  typed_parameter: -1,
  conditional: -1,

  parenthesized_expression: 1,
  parenthesized_list_splat: 1,
  or: 10,
  and: 11,
  not: 12,
  compare: 13,
  bitwise_or: 14,
  bitwise_and: 15,
  xor: 16,
  shift: 17,
  plus: 18,
  times: 19,
  unary: 20,
  power: 21,
  call: 22,
};

const SEMICOLON = ";";

module.exports = grammar({
  name: "mojo",

  extras: ($) => [$.comment, /[\s\f\uFEFF\u2060\u200B]|\\\r?\n/],

  conflicts: ($) => [
    [$.match_statement, $.keyword_identifier],
    [$.function_type],
    [$.match_statement, $.primary_expression],
    [$.default_parameter, $.keyword_argument],
    [$._origin_list, $._collection_elements],
    [$.function_definition],
    [$._import_list],
    [$._effect, $.function_type],
    [$.dotted_name],
    [$.parameter, $.primary_expression],
    [$.type_parameters, $.list],
    [$._patterns, $._collection_elements],
    [$._raises_type, $._raises_subscript],
    [$._raises_type, $._raises_attribute],
    [$.convention_parameter, $.primary_expression],
    [$._parameters],
    [$.argument_convention, $._contextual_convention],
    [$.parameter, $.argument_convention],
    [$.function_effect, $._contextual_convention],
    [$.list_splat_pattern, $.keyword_separator],
    [$.alias_statement, $.primary_expression],
    [$.match_statement],
    [$.parameter, $.pattern],
    [$.binding_pattern, $.argument_convention],
    [$.parameters, $.tuple_pattern],
    [$.binding_pattern, $.pattern],
    [$.pattern, $._collection_elements],
    [$.list_splat, $.as_pattern],
    [$.as_pattern, $.type],
    [$.transfer_expression, $.binary_operator],
    [$.transfer_expression, $.binary_operator, $.unary_operator],
    [$.primary_expression, $.pattern],
    [$.primary_expression, $.list_splat_pattern],
    [$.tuple, $.tuple_pattern],
    [$.list, $.list_pattern],
    [$.with_item, $._collection_elements],
    [$.named_expression, $.as_pattern],
  ],

  supertypes: ($) => [
    $._simple_statement,
    $._compound_statement,
    $.expression,
    $.primary_expression,
    $.pattern,
    $.parameter,
  ],

  externals: ($) => [
    $._newline,
    $._indent,
    $._dedent,
    $._string_start,
    $._string_content,
    $._string_end,

    // Mark comments as external tokens so that the external scanner is always
    // invoked, even if no external token is expected. This allows for better
    // error recovery, because the external scanner can maintain the overall
    // structure by returning dedent tokens whenever a dedent occurs, even
    // if no dedent is expected.
    $.comment,

    // Allow the external scanner to check for the validity of closing brackets
    // so that it can avoid returning dedent tokens between brackets.
    "]",
    ")",
    "}",
  ],

  inline: ($) => [
    $._simple_statement,
    $._compound_statement,
    $._suite,
    $._expressions,
    $._left_hand_side,
    $.keyword_identifier,
    $._parameter_name,
  ],

  word: ($) => $.identifier,

  rules: {
    module: ($) => repeat($._statement),

    _statement: ($) => choice($._simple_statements, $._compound_statement),

    // Simple statements

    _simple_statements: ($) => seq(sep1($._simple_statement, SEMICOLON), optional(SEMICOLON), $._newline),

    _simple_statement: ($) =>
      choice(
        $.future_import_statement,
        $.import_statement,
        $.import_from_statement,
        $.print_statement,
        $.assert_statement,
        $.expression_statement,
        $.return_statement,
        $.delete_statement,
        $.raise_statement,
        $.pass_statement,
        $.break_statement,
        $.continue_statement,
        $.global_statement,
        $.nonlocal_statement,
        $.exec_statement,
        $.alias_statement,
        $.var_statement,
      ),

    import_statement: ($) => seq("import", $._import_list),

    import_prefix: ($) => repeat1("."),

    relative_import: ($) => seq($.import_prefix, optional($.dotted_name)),

    future_import_statement: ($) =>
      seq("from", "__future__", "import", choice($._import_list, seq("(", $._import_list, ")"))),

    import_from_statement: ($) =>
      seq(
        "from",
        field("module_name", choice($.relative_import, $.dotted_name)),
        "import",
        choice($.wildcard_import, $._import_list, seq("(", $._import_list, ")")),
      ),

    _import_list: ($) => seq(commaSep1(field("name", choice($.dotted_name, $.aliased_import))), optional(",")),

    aliased_import: ($) => seq(field("name", $.dotted_name), "as", field("alias", $.identifier)),

    wildcard_import: ($) => "*",

    print_statement: ($) =>
      choice(
        prec(1, seq("print", $.chevron, repeat(seq(",", field("argument", $.expression))), optional(","))),
        prec(-10, seq("print", commaSep1(field("argument", $.expression)), optional(","))),
      ),

    chevron: ($) => seq(">>", $.expression),

    assert_statement: ($) => seq(optional("comptime"), "assert", commaSep1($.expression)),

    expression_statement: ($) =>
      choice($.expression, seq(commaSep1($.expression), optional(",")), $.assignment, $.augmented_assignment, $.yield),

    named_expression: ($) => seq(field("name", $._named_expression_lhs), ":=", field("value", $.expression)),

    _named_expression_lhs: ($) => choice($.identifier, $.keyword_identifier, $.tuple, $.attribute, $.subscript),

    return_statement: ($) => seq("return", optional($._expressions)),

    delete_statement: ($) => seq("del", $._expressions),

    _expressions: ($) => choice($.expression, $.expression_list),

    raise_statement: ($) => seq("raise", optional($._expressions), optional(seq("from", field("cause", $.expression)))),

    pass_statement: ($) => prec.left("pass"),
    break_statement: ($) => prec.left("break"),
    continue_statement: ($) => prec.left("continue"),

    // `comptime` declares a compile-time value; `alias` is its older spelling.
    alias_statement: ($) =>
      seq(
        choice("alias", "comptime"),
        choice(
          seq(
            field("name", $.identifier),
            optional(field("type_parameters", $.type_parameters)),
            choice(
              seq(
                optional(seq(":", field("type", $.type), repeat($.where_clause))),
                "=",
                field("value", $._right_hand_side),
              ),
              // An associated alias that a trait requires has a type and no value.
              seq(":", field("type", $.type), repeat($.where_clause)),
            ),
          ),
          seq(field("name", $.pattern_list), "=", field("value", $._right_hand_side)),
          // A constrained value names its condition before the type or value.
          seq(
            field("name", $.identifier),
            optional(field("type_parameters", $.type_parameters)),
            repeat1($.where_clause),
            "=",
            field("value", $._right_hand_side),
          ),
        ),
      ),

    // `var`, `ref` and `imm` bind a local by value, reference or immutable reference.
    var_statement: ($) =>
      seq(
        choice("var", "ref", "imm"),
        // A nested `var` or `ref` is redundant but accepted: `var ref a = var b = 1`.
        field("left", choice($._left_hand_side, alias($._nested_binding, $.binding_pattern))),
        optional(seq(":", field("type", $.type))),
        optional(seq("=", field("right", choice($._right_hand_side, alias($._nested_var_statement, $.var_statement))))),
      ),

    _nested_var_statement: ($) =>
      seq(
        choice("var", "ref"),
        field(
          "left",
          choice($._binding_name, alias($._nested_binding, $.binding_pattern), alias($._name_list, $.pattern_list)),
        ),
        optional(seq(":", field("type", $.type))),
        seq("=", field("right", choice($._right_hand_side, alias($._nested_var_statement, $.var_statement)))),
      ),

    // Names only, so that `var x = ref(a)` and `ref[0]` stay a call and a subscript.
    _name_list: ($) => seq($._binding_name, repeat1(seq(",", $._binding_name))),

    _nested_binding: ($) =>
      seq(choice("var", "ref"), choice($._binding_name, alias($._nested_binding, $.binding_pattern))),

    // `var` and `ref` are still names where nothing is left to bind: `var ref = 1`.
    _binding_name: ($) => choice($.identifier, alias(choice("var", "ref"), $.identifier)),

    // Compound statements

    _compound_statement: ($) =>
      choice(
        $.if_statement,
        $.for_statement,
        $.while_statement,
        $.try_statement,
        $.with_statement,
        $.function_definition,
        $.class_definition,
        $.struct_definition,
        $.trait_definition,
        $.decorated_definition,
        $.match_statement,
        $.guard_statement,
        $.union_definition,
        $.enum_definition,
        $.extension_definition,
        $.mlir_region_statement,
      ),

    if_statement: ($) =>
      seq(
        optional("comptime"),
        "if",
        $._condition_clauses,
        ":",
        field("consequence", $._suite),
        repeat(field("alternative", $.elif_clause)),
        optional(field("alternative", $.else_clause)),
      ),

    elif_clause: ($) => seq("elif", $._condition_clauses, ":", field("consequence", $._suite)),

    else_clause: ($) => seq("else", ":", field("body", $._suite)),

    // Deprecated `if first; second:`: a later clause may use what an earlier pattern bound.
    _condition_clauses: ($) => sep1(field("condition", $._condition), SEMICOLON),

    _condition: ($) => choice($.expression, $.case_condition),

    // `if case .some(value) = lookup():`
    case_condition: ($) =>
      // `if case == Int = T:` matches a compile-time value against a type or constant.
      seq("case", field("pattern", choice($._case_head, $.comparison_pattern)), "=", field("value", $.expression)),

    _case_head: ($) => alias(choice($.expression, $.list_splat_pattern, $.binding_pattern), $.case_pattern),

    // `var name` or `ref name` inside a pattern binds what it matches.
    binding_pattern: ($) =>
      choice(
        seq(choice("var", "ref"), $._binding_name),
        // A nested binding is redundant but accepted: `var ref name`.
        seq(choice("var", "ref"), $.binding_pattern),
        prec(PREC.call, seq(choice("var", "ref"), choice($.attribute, $.subscript))),
      ),

    // `guard condition else:` leaves the enclosing block when the condition fails.
    guard_statement: ($) =>
      seq(optional("comptime"), "guard", $._condition_clauses, "else", ":", field("body", $._suite)),

    match_statement: ($) =>
      seq(
        optional("comptime"),
        // `__match` is the deprecated spelling.
        choice("match", "__match"),
        commaSep1(field("subject", choice($.expression, $.list_splat))),
        optional(","),
        ":",
        repeat(field("alternative", $.case_clause)),
      ),

    case_clause: ($) =>
      seq(
        "case",
        commaSep1(field("pattern", choice($._case_head, $.comparison_pattern))),
        optional(","),
        optional(field("guard", $.if_clause)),
        ":",
        field("consequence", $._suite),
      ),

    // `case == LIMIT:`
    comparison_pattern: ($) =>
      prec.right(sep1(seq(choice("==", "!=", "<", "<=", ">", ">="), $.primary_expression), "|")),

    // `for x in *a, *b:`
    _splat_list: ($) => seq($.list_splat, repeat1(seq(",", choice($.expression, $.list_splat))), optional(",")),

    for_statement: ($) =>
      seq(
        optional(choice("async", "comptime")),
        "for",
        optional(alias(choice("var", "ref"), $.argument_convention)),
        field("left", $._left_hand_side),
        "in",
        field("right", choice($._expressions, $.list_splat, alias($._splat_list, $.expression_list))),
        ":",
        field("body", $._suite),
        field("alternative", optional($.else_clause)),
      ),

    while_statement: ($) =>
      seq(
        optional("comptime"),
        "while",
        field("condition", $._condition),
        ":",
        field("body", $._suite),
        optional(field("alternative", $.else_clause)),
      ),

    try_statement: ($) =>
      seq(
        "try",
        ":",
        field("body", $._suite),
        choice(
          seq(repeat1($.except_clause), optional($.else_clause), optional($.finally_clause)),
          seq(repeat1($.except_group_clause), optional($.else_clause), optional($.finally_clause)),
          $.finally_clause,
        ),
      ),

    except_clause: ($) =>
      seq(
        "except",
        optional(
          choice(
            seq($.expression, optional(seq(choice("as", "__as", ","), $.expression))),
            seq(choice("as", "__as"), $.identifier),
          ),
        ),
        ":",
        $._suite,
      ),

    except_group_clause: ($) =>
      seq(
        alias(token(seq("except", /[ \t]*/, "*")), "except*"),
        seq($.expression, optional(seq("as", $.expression))),
        ":",
        $._suite,
      ),

    finally_clause: ($) => seq("finally", ":", $._suite),

    with_statement: ($) => seq(optional("async"), "with", $.with_clause, ":", field("body", $._suite)),

    with_clause: ($) =>
      choice(seq(commaSep1($.with_item), optional(",")), seq("(", commaSep1($.with_item), optional(","), ")")),

    with_item: ($) => prec.dynamic(1, seq(field("value", $.expression))),

    function_definition: ($) =>
      seq(
        optional("async"),
        choice("def", "fn"),
        field("name", $.identifier),
        optional(field("type_parameters", $.type_parameters)),
        field("parameters", $.parameters),
        repeat($._effect),
        optional($._return_annotation),
        repeat($._effect),
        repeat($.where_clause),
        repeat($._effect),
        ":",
        field("body", $._suite),
      ),

    raises_clause: ($) => prec.right(seq("raises", optional(field("type", alias($._raises_type, $.type))))),

    _raises_type: ($) =>
      choice(
        $.identifier,
        alias($._raises_attribute, $.attribute),
        alias($._raises_subscript, $.subscript),
        $.parenthesized_expression,
      ),

    _raises_attribute: ($) =>
      seq(
        field("object", choice($.identifier, alias($._raises_attribute, $.attribute))),
        ".",
        field("attribute", $.identifier),
      ),

    _raises_subscript: ($) =>
      seq(
        field("value", choice($.identifier, alias($._raises_attribute, $.attribute))),
        "[",
        commaSep1(field("subscript", $.expression)),
        "]",
      ),

    _return_annotation: ($) =>
      seq("->", optional(alias($._ref_convention, $.argument_convention)), field("return_type", $.type)),

    _effect: ($) => choice($.raises_clause, $.function_effect, $.capture_list),

    // `capturing [origins]`, `escaping`, `thin`, `abi("C")` and the like.
    function_effect: ($) =>
      prec.right(
        choice(
          seq("capturing", optional($._origin_list)),
          "escaping",
          seq("thin", optional($._origin_list)),
          "imm",
          "mut",
          "deinit",
          "unified",
          "register_passable",
          seq("abi", "(", $.expression, ")"),
          seq("__accesses", "(", commaSep1($._access), optional(","), ")"),
        ),
      ),

    _origin_list: ($) => seq("[", commaSep1($.expression), optional(","), "]"),

    _access: ($) =>
      choice(
        seq(optional(alias(choice("read", "mut", "imm", "none"), $.argument_convention)), $.expression),
        $.keyword_argument,
      ),

    // The values a closure captures: `{mut total, read limit}`.
    capture_list: ($) =>
      seq(
        "{",
        optional(
          commaSep1(
            choice(
              seq(optional($._capture_convention), $.identifier, optional("^")),
              // A convention alone applies to everything else that is captured.
              seq($._capture_convention, optional("^")),
            ),
          ),
        ),
        optional(","),
        "}",
      ),

    _capture_convention: ($) => alias(choice("read", "mut", "var", "ref", "imm", "owned"), $.argument_convention),

    where_clause: ($) => prec.right(seq("where", $.expression, optional(seq("else", $.expression)))),

    // The type of a function value: `def(Int, mut x: String) raises -> Bool`.
    function_type: ($) =>
      prec.right(
        seq(
          choice("def", "fn"),
          optional(field("type_parameters", $.type_parameters)),
          "(",
          optional(seq(commaSep1(seq($._function_type_parameter, optional($.where_clause))), optional(","))),
          ")",
          repeat($._effect),
          optional($._return_annotation),
          repeat($.function_effect),
          repeat($.where_clause),
          repeat($.function_effect),
        ),
      ),

    _function_type_parameter: ($) =>
      choice(
        $.type,
        $.typed_parameter,
        $.convention_parameter,
        alias($._unnamed_convention_parameter, $.convention_parameter),
        $.keyword_separator,
        $.positional_separator,
        $.default_parameter,
        $.typed_default_parameter,
        alias($._unnamed_typed_parameter, $.typed_parameter),
      ),

    // `def (:Int) -> Int` leaves the parameter unnamed.
    _unnamed_typed_parameter: ($) => seq(":", field("type", $.type)),

    _unnamed_convention_parameter: ($) => seq(field("convention", $.argument_convention), $.type),

    parameters: ($) => seq("(", optional($._parameters), ")"),

    lambda_parameters: ($) => prec.dynamic(1, $._parameters),

    list_splat: ($) => seq("*", $.expression),

    dictionary_splat: ($) => seq("**", $.expression),

    global_statement: ($) => seq("global", commaSep1($.identifier)),

    nonlocal_statement: ($) => seq("nonlocal", commaSep1($.identifier)),

    exec_statement: ($) => seq("exec", field("code", $.string), optional(seq("in", commaSep1($.expression)))),

    class_definition: ($) =>
      seq(
        "class",
        field("name", $.identifier),
        field("superclasses", optional($.argument_list)),
        ":",
        field("body", $._suite),
      ),
    struct_definition: ($) =>
      seq(
        "struct",
        field("name", $.identifier),
        optional(field("type_parameters", $.type_parameters)),
        field("superclasses", optional(alias($._conformance_list, $.argument_list))),
        repeat($.where_clause),
        ":",
        field("body", $._suite),
      ),

    _conformance_list: ($) => seq("(", optional(seq(commaSep1($._conformance), optional(","))), ")"),

    _conformance: ($) => choice($.expression, $.keyword_argument, $.conditional_conformance),

    conditional_conformance: ($) =>
      choice(seq($.expression, $.where_clause), seq($.not_operator, "else", $.expression)),

    union_definition: ($) =>
      seq(
        // `__union` is the deprecated spelling.
        choice("union", "__union"),
        field("name", $.identifier),
        optional(field("type_parameters", $.type_parameters)),
        field("superclasses", optional(alias($._conformance_list, $.argument_list))),
        repeat($.where_clause),
        ":",
        field("body", alias($._union_body, $.block)),
      ),

    _union_body: ($) =>
      // `enum Name: case only` declares its cases on the same line.
      choice(seq($._indent, repeat(choice($.union_case, $._statement)), $._dedent), $.union_case),

    // `case word(String)` in a union.
    union_case: ($) =>
      seq(
        "case",
        field("name", $.identifier),
        optional($.argument_list),
        choice($._newline, seq(";", optional($._newline))),
      ),

    // `__mlir_region name(arg: Type):` opens a region of an MLIR operation.
    mlir_region_statement: ($) =>
      seq(
        "__mlir_region",
        field("name", $.identifier),
        field("parameters", $.parameters),
        ":",
        field("body", $._suite),
      ),

    extension_definition: ($) =>
      seq(
        "__extension",
        field("name", $.identifier),
        field("superclasses", optional(alias($._conformance_list, $.argument_list))),
        ":",
        field("body", $._suite),
      ),

    enum_definition: ($) =>
      seq(
        // `__enum` is the deprecated spelling.
        choice("enum", "__enum"),
        field("name", $.identifier),
        optional(field("type_parameters", $.type_parameters)),
        field("superclasses", optional(alias($._conformance_list, $.argument_list))),
        repeat($.where_clause),
        ":",
        field("body", alias($._union_body, $.block)),
      ),

    trait_definition: ($) =>
      seq(
        "trait",
        field("name", $.identifier),
        field("superclasses", optional(alias($._conformance_list, $.argument_list))),
        ":",
        field("body", $._suite),
      ),

    // Compile-time parameters: `[T: Copyable, //, n: Int = 4]`. A `//` ends the inferred-only ones.
    type_parameters: ($) =>
      seq(
        "[",
        optional(seq(commaSep1(seq(choice($.parameter, $.infer_separator), optional($.where_clause))), optional(","))),
        "]",
      ),

    infer_separator: (_) => "//",

    parenthesized_list_splat: ($) =>
      prec(
        PREC.parenthesized_list_splat,
        seq("(", choice(alias($.parenthesized_list_splat, $.parenthesized_expression), $.list_splat), ")"),
      ),

    argument_list: ($) =>
      seq(
        "(",
        optional(
          commaSep1(
            choice(
              $.expression,
              $.list_splat,
              $.dictionary_splat,
              alias($.parenthesized_list_splat, $.parenthesized_expression),
              $.keyword_argument,
              $.binding_pattern,
            ),
          ),
        ),
        optional(","),
        ")",
      ),

    decorated_definition: ($) =>
      seq(
        repeat1($.decorator),
        field(
          "definition",
          choice(
            $.class_definition,
            $.struct_definition,
            $.trait_definition,
            $.union_definition,
            $.enum_definition,
            $.function_definition,
            alias($._decorated_declaration, $.block),
            $.import_from_statement,
            $.import_statement,
          ),
        ),
      ),

    // Decorators also apply to fields and compile-time declarations.
    _decorated_declaration: ($) => seq(choice($.var_statement, $.alias_statement), $._newline),

    decorator: ($) => seq("@", $.expression, $._newline),

    _suite: ($) => choice(alias($._simple_statements, $.block), seq($._indent, $.block), alias($._newline, $.block)),

    block: ($) => seq(repeat($._statement), $._dedent),

    expression_list: ($) =>
      prec.right(
        seq($.expression, choice(",", seq(repeat1(seq(",", choice($.expression, $.list_splat))), optional(",")))),
      ),

    dotted_name: ($) => sep1($.identifier, "."),

    // Patterns

    _parameters: ($) => seq(commaSep1($.parameter), optional(",")),

    _patterns: ($) => seq(commaSep1(choice($.pattern, $.binding_pattern)), optional(",")),

    parameter: ($) =>
      choice(
        $._parameter_name,
        $.convention_parameter,
        $.typed_parameter,
        $.default_parameter,
        $.typed_default_parameter,
        $.list_splat_pattern,
        $.keyword_separator,
        $.positional_separator,
        $.dictionary_splat_pattern,
      ),

    convention_parameter: ($) =>
      seq(
        field("convention", $.argument_convention),
        choice(
          $._parameter_name,
          $.typed_parameter,
          $.default_parameter,
          $.typed_default_parameter,
          $.list_splat_pattern,
          $.dictionary_splat_pattern,
        ),
      ),

    argument_convention: ($) => choice($._contextual_convention, seq("out", $._origin_list), "var", $._ref_convention),

    // `ref` may name the origin it borrows from: `ref [origin] value: T`.
    _ref_convention: ($) => prec.right(seq("ref", optional($._origin_list))),

    // These are only conventions in front of a parameter name; elsewhere they are identifiers.
    _contextual_convention: ($) => choice("read", "mut", "out", "owned", "inout", "borrowed", "deinit", "imm"),

    _parameter_name: ($) => choice($.identifier, alias($._contextual_convention, $.identifier)),

    pattern: ($) =>
      choice(
        $.identifier,
        $.keyword_identifier,
        $.subscript,
        $.attribute,
        $.list_splat_pattern,
        $.tuple_pattern,
        $.list_pattern,
        // A call that returns a reference can be assigned to.
        $.call,
      ),

    tuple_pattern: ($) => seq("(", optional($._patterns), ")"),

    list_pattern: ($) => seq("[", optional($._patterns), "]"),

    default_parameter: ($) => seq(field("name", $._parameter_name), "=", field("value", $.expression)),

    typed_default_parameter: ($) =>
      prec(
        PREC.typed_parameter,
        seq(field("name", $._parameter_name), ":", field("type", $.type), "=", field("value", $.expression)),
      ),

    list_splat_pattern: ($) => seq("*", choice($.identifier, $.keyword_identifier, $.subscript, $.attribute)),

    dictionary_splat_pattern: ($) => seq("**", choice($.identifier, $.keyword_identifier, $.subscript, $.attribute)),

    // Extended patterns (patterns allowed in match statement are far more flexible than simple patterns though still a subset of "expression")

    as_pattern: ($) => prec.left(seq($.expression, "as", field("alias", alias($.expression, $.as_pattern_target)))),

    // Expressions

    _expression_within_for_in_clause: ($) => choice($.expression, alias($.lambda_within_for_in_clause, $.lambda)),

    expression: ($) =>
      choice(
        $.comparison_operator,
        $.not_operator,
        $.boolean_operator,
        $.await,
        $.lambda,
        $.primary_expression,
        $.conditional_expression,
        $.named_expression,
        $.as_pattern,
      ),

    primary_expression: ($) =>
      choice(
        $.binary_operator,
        $.identifier,
        $.keyword_identifier,
        $.string,
        $.concatenated_string,
        $.integer,
        $.float,
        $.true,
        $.false,
        $.none,
        $.unary_operator,
        $.attribute,
        $.subscript,
        $.call,
        $.list,
        $.list_comprehension,
        $.dictionary,
        $.dictionary_comprehension,
        $.set,
        $.set_comprehension,
        $.tuple,
        $.parenthesized_expression,
        $.generator_expression,
        $.ellipsis,
        $.inferred_member,
        $.transfer_expression,
        $.function_type,
        $.generator_type,
      ),

    // MLIR generator type: `__generator_type[n: Int] Result`.
    generator_type: ($) => prec.right(seq("__generator_type", optional($.type_parameters), $.type)),

    // A member of the type the context expects: `.float32`.
    inferred_member: ($) => seq(".", field("attribute", $.identifier)),

    // `value^` gives up ownership.
    transfer_expression: ($) => prec.dynamic(-1, prec(PREC.call, seq($.primary_expression, "^"))),

    not_operator: ($) => prec(PREC.not, seq("not", field("argument", $.expression))),

    boolean_operator: ($) =>
      choice(
        prec.left(PREC.and, seq(field("left", $.expression), field("operator", "and"), field("right", $.expression))),
        prec.left(PREC.or, seq(field("left", $.expression), field("operator", "or"), field("right", $.expression))),
      ),

    binary_operator: ($) => {
      const table = [
        [prec.left, "+", PREC.plus],
        [prec.left, "-", PREC.plus],
        [prec.left, "*", PREC.times],
        [prec.left, "@", PREC.times],
        [prec.left, "/", PREC.times],
        [prec.left, "%", PREC.times],
        [prec.left, "//", PREC.times],
        [prec.right, "**", PREC.power],
        [prec.left, "|", PREC.bitwise_or],
        [prec.left, "&", PREC.bitwise_and],
        [prec.left, "^", PREC.xor],
        [prec.left, "<<", PREC.shift],
        [prec.left, ">>", PREC.shift],
      ];

      return choice(
        ...table.map(([fn, operator, precedence]) =>
          fn(
            precedence,
            seq(field("left", $.primary_expression), field("operator", operator), field("right", $.primary_expression)),
          ),
        ),
      );
    },

    unary_operator: ($) =>
      prec(PREC.unary, seq(field("operator", choice("+", "-", "~")), field("argument", $.primary_expression))),

    comparison_operator: ($) =>
      prec.left(
        PREC.compare,
        seq(
          $.primary_expression,
          repeat1(
            seq(
              field(
                "operators",
                choice(
                  "<",
                  "<=",
                  "==",
                  "!=",
                  ">=",
                  ">",
                  "<>",
                  "in",
                  alias(seq("not", "in"), "not in"),
                  "is",
                  alias(seq("is", "not"), "is not"),
                ),
              ),
              $.primary_expression,
            ),
          ),
        ),
      ),

    lambda: ($) =>
      prec(
        PREC.lambda,
        seq(
          "lambda",
          optional(field("type_parameters", $.type_parameters)),
          optional(field("parameters", choice($.lambda_parameters, $.parameters))),
          repeat($._effect),
          optional($._return_annotation),
          ":",
          field("body", $.expression),
        ),
      ),

    lambda_within_for_in_clause: ($) =>
      seq(
        "lambda",
        field("parameters", optional($.lambda_parameters)),
        ":",
        field("body", $._expression_within_for_in_clause),
      ),

    assignment: ($) =>
      seq(
        field("left", $._left_hand_side),
        choice(
          seq("=", field("right", $._right_hand_side)),
          seq(":", field("type", $.type)),
          seq(":", field("type", $.type), "=", field("right", $._right_hand_side)),
        ),
      ),

    augmented_assignment: ($) =>
      seq(
        field("left", $._left_hand_side),
        field("operator", choice("+=", "-=", "*=", "/=", "@=", "//=", "%=", "**=", ">>=", "<<=", "&=", "^=", "|=")),
        field("right", $._right_hand_side),
      ),

    _left_hand_side: ($) => choice($.pattern, $.pattern_list),

    pattern_list: ($) =>
      seq($.pattern, choice(",", seq(repeat1(seq(",", choice($.pattern, $.binding_pattern))), optional(",")))),

    _right_hand_side: ($) => choice($.expression, $.expression_list, $.assignment, $.augmented_assignment, $.yield),

    yield: ($) => prec.right(seq("yield", choice(seq("from", $.expression), optional($._expressions)))),

    attribute: ($) =>
      prec(PREC.call, seq(field("object", $.primary_expression), ".", field("attribute", $.identifier))),

    subscript: ($) =>
      prec(
        PREC.call,
        seq(
          field("value", $.primary_expression),
          "[",
          optional(
            seq(
              commaSep1(
                field(
                  "subscript",
                  choice(
                    $.expression,
                    $.slice,
                    $.keyword_argument,
                    $.list_splat,
                    alias($._keyword_slice, $.keyword_argument),
                  ),
                ),
              ),
              optional(","),
            ),
          ),
          "]",
        ),
      ),

    // `text[byte=start:end]`
    _keyword_slice: ($) => seq(field("name", $.identifier), "=", field("value", $.slice)),

    slice: ($) => seq(optional($.expression), ":", optional($.expression), optional(seq(":", optional($.expression)))),

    ellipsis: ($) => "...",

    call: ($) =>
      prec(
        PREC.call,
        seq(
          field("function", $.primary_expression),
          field("arguments", choice($.generator_expression, $.argument_list)),
        ),
      ),

    typed_parameter: ($) =>
      prec(
        PREC.typed_parameter,
        seq(choice($._parameter_name, $.list_splat_pattern, $.dictionary_splat_pattern), ":", field("type", $.type)),
      ),

    type: ($) => choice($.expression, $.list_splat),

    keyword_argument: ($) =>
      seq(
        field("name", choice($.identifier, $.keyword_identifier)),
        "=",
        field("value", choice($.expression, $.binding_pattern)),
      ),

    // Literals

    list: ($) => seq("[", optional($._collection_elements), "]"),

    set: ($) => seq("{", $._collection_elements, "}"),

    tuple: ($) => seq("(", optional($._collection_elements), ")"),

    dictionary: ($) => seq("{", optional(commaSep1(choice($.pair, $.dictionary_splat))), optional(","), "}"),

    pair: ($) => seq(field("key", $.expression), ":", field("value", $.expression)),

    list_comprehension: ($) => seq("[", field("body", $.expression), $._comprehension_clauses, "]"),

    dictionary_comprehension: ($) => seq("{", field("body", $.pair), $._comprehension_clauses, "}"),

    set_comprehension: ($) => seq("{", field("body", $.expression), $._comprehension_clauses, "}"),

    generator_expression: ($) => seq("(", field("body", $.expression), $._comprehension_clauses, ")"),

    _comprehension_clauses: ($) => seq($.for_in_clause, repeat(choice($.for_in_clause, $.if_clause))),

    parenthesized_expression: ($) => prec(PREC.parenthesized_expression, seq("(", choice($.expression, $.yield), ")")),

    _collection_elements: ($) =>
      seq(
        commaSep1(
          choice(
            $.expression,
            $.yield,
            $.list_splat,
            $.parenthesized_list_splat,
            $.binding_pattern,
            $.keyword_argument,
            $.comparison_pattern,
          ),
        ),
        optional(","),
      ),

    for_in_clause: ($) =>
      prec.left(
        seq(
          optional("async"),
          "for",
          field("left", $._left_hand_side),
          "in",
          field("right", commaSep1($._expression_within_for_in_clause)),
          optional(","),
        ),
      ),

    if_clause: ($) => seq("if", $.expression),

    conditional_expression: ($) =>
      prec.right(PREC.conditional, seq($.expression, "if", $.expression, "else", $.expression)),

    concatenated_string: ($) => seq($.string, repeat1($.string)),

    string: ($) =>
      seq(
        field("prefix", alias($._string_start, '"')),
        repeat(choice(field("interpolation", $.interpolation), field("string_content", $.string_content))),
        field("suffix", alias($._string_end, '"')),
      ),

    string_content: ($) =>
      prec.right(
        0,
        repeat1(choice($._escape_interpolation, $.escape_sequence, $._not_escape_sequence, $._string_content)),
      ),

    interpolation: ($) =>
      seq(
        token.immediate("{"),
        field("expression", $._f_expression),
        optional("="),
        optional(field("type_conversion", $.type_conversion)),
        optional(field("format_specifier", $.format_specifier)),
        "}",
      ),

    _f_expression: ($) => choice($.expression, $.expression_list, $.yield),

    _escape_interpolation: ($) => token.immediate(choice("{{", "}}")),

    escape_sequence: ($) =>
      token.immediate(
        prec(
          1,
          seq("\\", choice(/u[a-fA-F\d]{4}/, /U[a-fA-F\d]{8}/, /x[a-fA-F\d]{2}/, /\d{3}/, /\r?\n/, /['"abfrntv\\]/)),
        ),
      ),

    _not_escape_sequence: ($) => token.immediate("\\"),

    format_specifier: ($) =>
      seq(":", repeat(choice(token(prec(1, /[^{}\n]+/)), alias($.interpolation, $.format_expression)))),

    type_conversion: ($) => /![a-z]/,

    integer: ($) =>
      token(
        choice(
          seq(choice("0x", "0X"), repeat1(/_*[A-Fa-f0-9]+/), optional(/[Ll]/)),
          seq(choice("0o", "0O"), repeat1(/_?[0-7]+/), optional(/[Ll]/)),
          seq(choice("0b", "0B"), repeat1(/_?[0-1]+/), optional(/[Ll]/)),
          seq(
            repeat1(/[0-9]+_*/),
            choice(
              optional(/[Ll]/), // long numbers
              optional(/[jJ]/), // complex numbers
            ),
          ),
        ),
      ),

    float: ($) => {
      const digits = repeat1(/[0-9]+_*/);
      const exponent = seq(/[eE][\+-]?/, digits);

      return token(
        seq(
          choice(
            seq(digits, ".", optional(digits), optional(exponent)),
            seq(optional(digits), ".", digits, optional(exponent)),
            seq(digits, exponent),
          ),
          optional(choice(/[Ll]/, /[jJ]/)),
        ),
      );
    },

    // A name in backticks may hold any character: MLIR operations and escaped keywords.
    identifier: ($) => token(choice(/[_\p{XID_Start}][_\p{XID_Continue}]*/, /`[^`\n]*`/)),

    keyword_identifier: ($) =>
      choice(
        prec(-3, alias(choice("print", "exec", "async", "await", "imm", "guard", "union", "enum"), $.identifier)),
        prec(-3, alias(choice("var", "ref"), $.identifier)),
        // `match(value)` is a call: whether `match` opens a statement is known only at the `:`.
        prec.dynamic(-1, alias("match", $.identifier)),
      ),

    true: ($) => "True",
    false: ($) => "False",
    none: ($) => "None",

    await: ($) => prec(PREC.unary, seq("await", $.expression)),

    comment: ($) => token(seq("#", /.*/)),

    positional_separator: ($) => "/",
    keyword_separator: ($) => "*",
  },
});

function commaSep1(rule) {
  return sep1(rule, ",");
}

function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

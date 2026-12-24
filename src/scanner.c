#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <assert.h>
#include <string.h>

enum TokenType {
    NEWLINE,
    INDENT,
    DEDENT,
    STRING_START,
    STRING_CONTENT,
    STRING_END,
    COMMENT,
    CLOSE_PAREN,
    CLOSE_BRACKET,
    CLOSE_BRACE,
};

enum {
    SINGLE_QUOTE = 1 << 0,
    DOUBLE_QUOTE = 1 << 1,
    RAW = 1 << 3,
    FORMAT = 1 << 4,
    TRIPLE = 1 << 5,
    BYTES = 1 << 6,
};

// The serialized state is one count byte, one byte per open string and two bytes per open indentation level. These
// limits keep it within TREE_SITTER_SERIALIZATION_BUFFER_SIZE; input nested deeper is a parse error. ~keep
#define MAX_DELIMITERS UINT8_MAX
#define MAX_INDENTS ((TREE_SITTER_SERIALIZATION_BUFFER_SIZE - 1 - MAX_DELIMITERS) / 2)

static_assert(1 + MAX_DELIMITERS + 2 * MAX_INDENTS <= TREE_SITTER_SERIALIZATION_BUFFER_SIZE, "scanner state too big");

typedef struct {
    // The base indentation of zero is always at the bottom and is not serialized. ~keep
    Array(uint16_t) indents;
    Array(uint8_t) delimiters;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static int32_t end_character(uint8_t flags) {
    if (flags & SINGLE_QUOTE) {
        return '\'';
    }
    if (flags & DOUBLE_QUOTE) {
        return '"';
    }
    return 0;
}

// Scans string content or the end of the innermost string. Returns true when the lexer position decides the outcome,
// with that outcome in `found`; false when indentation scanning must continue. ~keep
static bool scan_string(Scanner *scanner, TSLexer *lexer, bool *found) {
    uint8_t flags = *array_back(&scanner->delimiters);
    int32_t end = end_character(flags);
    bool has_content = false;

    while (lexer->lookahead) {
        if ((lexer->lookahead == '{' || lexer->lookahead == '}') && (flags & FORMAT)) {
            lexer->mark_end(lexer);
            lexer->result_symbol = STRING_CONTENT;
            *found = has_content;
            return true;
        }
        if (lexer->lookahead == '\\') {
            if (flags & RAW) {
                // Step over the backslash and any escaped quote. ~keep
                advance(lexer);
                if (lexer->lookahead == end || lexer->lookahead == '\\') {
                    advance(lexer);
                } else if (lexer->lookahead == '\r' || lexer->lookahead == '\n') {
                    // A backslash continues even a raw string onto the next line. ~keep
                    bool carriage_return = lexer->lookahead == '\r';
                    advance(lexer);
                    if (carriage_return && lexer->lookahead == '\n') {
                        advance(lexer);
                    }
                }
                continue;
            }
            if (flags & BYTES) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == 'N' || lexer->lookahead == 'u' || lexer->lookahead == 'U') {
                    // In bytes strings \N{...}, \uXXXX and \UXXXXXXXX are not escape sequences. ~keep
                    advance(lexer);
                } else {
                    lexer->result_symbol = STRING_CONTENT;
                    *found = has_content;
                    return true;
                }
            } else {
                lexer->mark_end(lexer);
                lexer->result_symbol = STRING_CONTENT;
                *found = has_content;
                return true;
            }
        } else if (lexer->lookahead == end) {
            *found = true;
            if (flags & TRIPLE) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == end) {
                    advance(lexer);
                    if (lexer->lookahead == end) {
                        if (has_content) {
                            lexer->result_symbol = STRING_CONTENT;
                        } else {
                            advance(lexer);
                            lexer->mark_end(lexer);
                            (void)array_pop(&scanner->delimiters);
                            lexer->result_symbol = STRING_END;
                        }
                        return true;
                    }
                }
                lexer->mark_end(lexer);
                lexer->result_symbol = STRING_CONTENT;
                return true;
            }
            if (has_content) {
                lexer->result_symbol = STRING_CONTENT;
            } else {
                advance(lexer);
                (void)array_pop(&scanner->delimiters);
                lexer->result_symbol = STRING_END;
            }
            lexer->mark_end(lexer);
            return true;
        } else if (lexer->lookahead == '\n' && has_content && !(flags & TRIPLE)) {
            *found = false;
            return true;
        }
        advance(lexer);
        has_content = true;
    }
    return false;
}

static bool scan_string_start(Scanner *scanner, TSLexer *lexer) {
    uint8_t flags = 0;

    while (lexer->lookahead) {
        if (lexer->lookahead == 'f' || lexer->lookahead == 'F') {
            flags |= FORMAT;
        } else if (lexer->lookahead == 'r' || lexer->lookahead == 'R') {
            flags |= RAW;
        } else if (lexer->lookahead == 'b' || lexer->lookahead == 'B') {
            flags |= BYTES;
        } else if (lexer->lookahead == 't' || lexer->lookahead == 'T') {
            flags |= FORMAT;
        } else if (lexer->lookahead != 'u' && lexer->lookahead != 'U') {
            break;
        }
        advance(lexer);
    }

    int32_t quote = lexer->lookahead;
    // A backtick quotes a name, not a string.
    if (quote == '\'' || quote == '"') {
        flags |= quote == '\'' ? SINGLE_QUOTE : DOUBLE_QUOTE;
        advance(lexer);
        lexer->mark_end(lexer);
        if (lexer->lookahead == quote) {
            advance(lexer);
            if (lexer->lookahead == quote) {
                advance(lexer);
                lexer->mark_end(lexer);
                flags |= TRIPLE;
            }
        }
    }

    if (!end_character(flags) || scanner->delimiters.size >= MAX_DELIMITERS) {
        return false;
    }
    array_push(&scanner->delimiters, flags);
    lexer->result_symbol = STRING_START;
    return true;
}

bool tree_sitter_mojo_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    bool error_recovery_mode = valid_symbols[STRING_CONTENT] && valid_symbols[INDENT];
    bool within_brackets =
        valid_symbols[CLOSE_BRACE] || valid_symbols[CLOSE_PAREN] || valid_symbols[CLOSE_BRACKET];

    if (valid_symbols[STRING_CONTENT] && scanner->delimiters.size > 0 && !error_recovery_mode) {
        bool found = false;
        if (scan_string(scanner, lexer, &found)) {
            return found;
        }
    }

    lexer->mark_end(lexer);

    bool found_end_of_line = false;
    uint32_t indent_length = 0;
    int32_t first_comment_indent_length = -1;
    for (;;) {
        if (lexer->lookahead == '\n') {
            found_end_of_line = true;
            indent_length = 0;
            skip(lexer);
        } else if (lexer->lookahead == ' ') {
            indent_length++;
            skip(lexer);
        } else if (lexer->lookahead == '\r' || lexer->lookahead == '\f') {
            indent_length = 0;
            skip(lexer);
        } else if (lexer->lookahead == '\t') {
            indent_length += 8;
            skip(lexer);
        } else if (lexer->lookahead == '#') {
            if (first_comment_indent_length == -1) {
                first_comment_indent_length = (int32_t)indent_length;
            }
            while (lexer->lookahead && lexer->lookahead != '\n') {
                skip(lexer);
            }
            skip(lexer);
            indent_length = 0;
        } else if (lexer->lookahead == '\\') {
            skip(lexer);
            if (lexer->lookahead == '\r') {
                skip(lexer);
            }
            if (lexer->lookahead != '\n') {
                return false;
            }
            skip(lexer);
        } else if (lexer->lookahead == 0) {
            indent_length = 0;
            found_end_of_line = true;
            break;
        } else {
            break;
        }
    }

    if (found_end_of_line) {
        uint16_t current_indent_length = *array_back(&scanner->indents);

        if (valid_symbols[INDENT] && indent_length > current_indent_length) {
            if (scanner->indents.size > MAX_INDENTS || indent_length > UINT16_MAX) {
                return false;
            }
            array_push(&scanner->indents, (uint16_t)indent_length);
            lexer->result_symbol = INDENT;
            return true;
        }

        if ((valid_symbols[DEDENT] || (!valid_symbols[NEWLINE] && !within_brackets)) &&
            indent_length < current_indent_length &&
            // Wait to create a dedent token until any comments whose indentation matches the current block are
            // consumed. ~keep
            first_comment_indent_length < (int32_t)current_indent_length) {
            (void)array_pop(&scanner->indents);
            lexer->result_symbol = DEDENT;
            return true;
        }

        if (valid_symbols[NEWLINE] && !error_recovery_mode) {
            lexer->result_symbol = NEWLINE;
            return true;
        }
    }

    if (first_comment_indent_length == -1 && valid_symbols[STRING_START]) {
        return scan_string_start(scanner, lexer);
    }

    return false;
}

unsigned tree_sitter_mojo_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    unsigned size = 0;

    buffer[size++] = (char)scanner->delimiters.size;
    if (scanner->delimiters.size > 0) {
        memcpy(&buffer[size], scanner->delimiters.contents, scanner->delimiters.size);
        size += scanner->delimiters.size;
    }

    for (uint32_t i = 1; i < scanner->indents.size; i++) {
        uint16_t indent = *array_get(&scanner->indents, i);
        buffer[size++] = (char)(indent & 0xFF);
        buffer[size++] = (char)(indent >> 8);
    }

    return size;
}

void tree_sitter_mojo_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;

    array_clear(&scanner->delimiters);
    array_clear(&scanner->indents);
    array_push(&scanner->indents, 0);

    if (length == 0) {
        return;
    }

    unsigned size = 0;
    unsigned delimiter_count = (uint8_t)buffer[size++];
    for (unsigned i = 0; i < delimiter_count; i++) {
        array_push(&scanner->delimiters, (uint8_t)buffer[size++]);
    }

    while (size + 1 < length) {
        uint16_t low = (uint8_t)buffer[size++];
        uint16_t high = (uint8_t)buffer[size++];
        array_push(&scanner->indents, (uint16_t)(low | (high << 8)));
    }
}

void *tree_sitter_mojo_external_scanner_create(void) {
    Scanner *scanner = ts_calloc(1, sizeof(Scanner));
    tree_sitter_mojo_external_scanner_deserialize(scanner, NULL, 0);
    return scanner;
}

void tree_sitter_mojo_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    array_delete(&scanner->indents);
    array_delete(&scanner->delimiters);
    ts_free(scanner);
}

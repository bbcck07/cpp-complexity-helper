import * as vscode from 'vscode';

type LoopInfo = {
    line: number;
    kind: string;
    depth: number;
    condition: string;
};

type AnalysisResult = {
    file: string;
    date: string;
    loops: LoopInfo[];
    ifCount: number;
    maxDepth: number;
    complexity: string;
    notes: string[];
};

function maskCommentsAndStrings(source: string): string {
    let result = '';
    let state: 'code' | 'lineComment' | 'blockComment' | 'string' | 'char' = 'code';
    let escaped = false;

    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        const next = source[i + 1];

        if (state === 'code') {
            if (c === '/' && next === '/') {
                state = 'lineComment'; result += '  '; i++;
            } else if (c === '/' && next === '*') {
                state = 'blockComment'; result += '  '; i++;
            } else if (c === '"') {
                state = 'string'; result += ' ';
            } else if (c === "'") {
                state = 'char'; result += ' ';
            } else {
                result += c;
            }
        } else if (state === 'lineComment') {
            if (c === '\n') { state = 'code'; result += '\n'; }
            else result += ' ';
        } else if (state === 'blockComment') {
            if (c === '*' && next === '/') {
                result += '  '; i++; state = 'code';
            } else result += c === '\n' ? '\n' : ' ';
        } else {
            if (c === '\n') result += '\n';
            else result += ' ';
            if (escaped) escaped = false;
            else if (c === '\\') escaped = true;
            else if ((state === 'string' && c === '"') || (state === 'char' && c === "'")) state = 'code';
        }
    }
    return result;
}

function matchingBrace(text: string, open: number): number {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if (text[i] === '{') depth++;
        if (text[i] === '}') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function matchingParen(text: string, open: number): number {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if (text[i] === '(') depth++;
        if (text[i] === ')') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function skipSpaces(text: string, from: number): number {
    let i = from;
    while (i < text.length && /\s/.test(text[i])) i++;
    return i;
}

function findLoopEnd(text: string, kind: string, from: number): number {
    let bodyStart: number;
    if (kind === 'do') {
        bodyStart = skipSpaces(text, from);
    } else {
        const open = text.indexOf('(', from);
        if (open === -1) return from;
        const close = matchingParen(text, open);
        if (close === -1) return from;
        bodyStart = skipSpaces(text, close + 1);
        if (kind === 'while' && text[bodyStart] === ';') return -1;
    }
    if (text[bodyStart] === '{') {
        const close = matchingBrace(text, bodyStart);
        return close === -1 ? text.length : close;
    }
    const semicolon = text.indexOf(';', bodyStart);
    return semicolon === -1 ? text.length : semicolon;
}

function extractCondition(text: string, from: number, kind: string): string {
    if (kind === 'do') return '(условие проверяется в while после тела)';
    const open = text.indexOf('(', from);
    if (open === -1) return '(условие не распознано)';
    const close = matchingParen(text, open);
    if (close === -1) return '(условие не распознано)';
    return text.slice(open + 1, close).trim() || '(пустое условие)';
}

function analyzeSource(source: string, file: string): AnalysisResult {
    const clean = maskCommentsAndStrings(source);
    const loopRegex = /\b(for|while|do)\b/g;
    const loops: LoopInfo[] = [];
    const loopRanges: Array<{ start: number; end: number }> = [];

    let match: RegExpExecArray | null;
    while ((match = loopRegex.exec(clean)) !== null) {
        const start = match.index;
        const end = findLoopEnd(clean, match[1], loopRegex.lastIndex);
        if (end === -1) continue;
        loopRanges.push({ start, end });
        loops.push({
            line: clean.slice(0, start).split('\n').length,
            kind: match[1],
            depth: 1,
            condition: extractCondition(clean, loopRegex.lastIndex, match[1])
        });
    }

    for (let i = 0; i < loops.length; i++) {
        let depth = 1;
        const currentStart = loopRanges[i].start;
        for (let j = 0; j < loopRanges.length; j++) {
            if (i !== j && loopRanges[j].start < currentStart && loopRanges[j].end >= currentStart) {
                depth++;
            }
        }
        loops[i].depth = depth;
    }

    const ifCount = (clean.match(/\bif\b/g) || []).length;
    const maxDepth = loops.reduce((max, item) => Math.max(max, item.depth), 0);
    const notes: string[] = [];

    if (loops.length === 0) notes.push('Циклы не найдены.');
    else notes.push(`Найдено циклов: ${loops.length}.`);
    if (maxDepth >= 2) notes.push('Есть вложенные циклы: сложность зависит от числа итераций каждого уровня.');
    else if (loops.length > 0) notes.push('Вложенные циклы не обнаружены.');

    let complexity = 'O(1) по обнаруженным циклам';
    if (maxDepth === 1) complexity = 'Ориентировочно O(n)';
    if (maxDepth === 2) complexity = 'Ориентировочно O(n²)';
    if (maxDepth >= 3) complexity = `Ориентировочно O(n^${maxDepth})`;

    notes.push('Оценка эвристическая: точные границы циклов не вычисляются.');
    return {
        file,
        date: new Date().toLocaleString(),
        loops,
        ifCount,
        maxDepth,
        complexity,
        notes
    };
}

function formatResult(result: AnalysisResult): string {
    const lines = [
        `Файл: ${result.file}`,
        `Дата: ${result.date}`,
        `Циклов: ${result.loops.length}`,
        `Условных операторов if: ${result.ifCount}`,
        `Максимальная вложенность циклов: ${result.maxDepth}`,
        `Предварительная оценка: ${result.complexity}`,
        '',
        'Найденные циклы:'
    ];
    if (result.loops.length === 0) lines.push('  — нет');
    result.loops.forEach((loop, index) => {
        lines.push(`  ${index + 1}. ${loop.kind}, строка ${loop.line}, глубина ${loop.depth}, условие: ${loop.condition}`);
    });
    lines.push('', 'Примечания:');
    result.notes.forEach(note => lines.push(`  • ${note}`));
    return lines.join('\n');
}

export function activate(context: vscode.ExtensionContext): void {
    const output = vscode.window.createOutputChannel('C++ Complexity Helper');
    context.subscriptions.push(output);

    context.subscriptions.push(vscode.commands.registerCommand('cppComplexityHelper.analyze', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('Сначала откройте файл C++.');
            return;
        }
        if (editor.document.languageId !== 'cpp' && !editor.document.fileName.endsWith('.h') && !editor.document.fileName.endsWith('.hpp')) {
            vscode.window.showWarningMessage('Команда предназначена для файлов C++.');
            return;
        }

        const result = analyzeSource(editor.document.getText(), editor.document.fileName);
        output.clear();
        output.appendLine(formatResult(result));
        output.show(true);

        const history = context.workspaceState.get<AnalysisResult[]>('history', []);
        history.unshift(result);
        await context.workspaceState.update('history', history.slice(0, 20));
        vscode.window.showInformationMessage(`Анализ завершён: ${result.loops.length} циклов.`);
    }));

    context.subscriptions.push(vscode.commands.registerCommand('cppComplexityHelper.showHistory', () => {
        const history = context.workspaceState.get<AnalysisResult[]>('history', []);
        output.clear();
        if (history.length === 0) output.appendLine('История анализов пуста.');
        else history.forEach((item, index) => {
            output.appendLine(`${index + 1}. ${item.date} | ${item.file} | циклов: ${item.loops.length} | ${item.complexity}`);
        });
        output.show(true);
    }));

    context.subscriptions.push(vscode.commands.registerCommand('cppComplexityHelper.clearHistory', async () => {
        await context.workspaceState.update('history', []);
        vscode.window.showInformationMessage('История анализов очищена.');
    }));
}

export function deactivate(): void {
}
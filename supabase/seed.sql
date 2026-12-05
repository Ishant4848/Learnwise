-- Learnwise — AI Learning Companion
-- Reproducible Seed Data for Initial Curriculum, Binary Search Lesson, Exercises, and Achievements

-- Fixed deterministic UUIDs make seed.sql idempotent and safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Subjects
-- ---------------------------------------------------------------------------
insert into public.subjects (id, name, slug, description, icon, sort_order, is_published)
values
  (
    '11111111-1111-4111-8111-111111111101',
    'Data Structures and Algorithms',
    'dsa',
    'Master searching, sorting, recursion, complexity analysis, and algorithmic problem-solving step by step.',
    'layers',
    1,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Programming Fundamentals',
    'fundamentals',
    'Build rock-solid intuition for variables, conditions, loops, functions, arrays, and debugging.',
    'compass',
    2,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'Programming Languages',
    'languages',
    'Apply concepts idiomatically in Python, JavaScript, Java, C++, and C with guided code tracing.',
    'code',
    3,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'Web Development',
    'web-dev',
    'Understand semantic HTML, responsive CSS, DOM manipulation, and asynchronous API requests.',
    'globe',
    4,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111105',
    'Mathematics & Quantitative Reasoning',
    'mathematics',
    'Solve arithmetic, order of operations, percentages, averages, and linear algebra equations step by step.',
    'calculator',
    5,
    true
  )
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon,
  sort_order = excluded.sort_order,
  is_published = excluded.is_published;

-- ---------------------------------------------------------------------------
-- 2. Courses
-- ---------------------------------------------------------------------------
insert into public.courses (id, subject_id, title, slug, description, difficulty_level, availability_status, sort_order, is_published)
values
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'Searching & Core Algorithms',
    'searching-core-algorithms',
    'Learn how computers find information efficiently — from Linear Search to Binary Search and Big-O complexity.',
    'all',
    'available',
    1,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111102',
    'Core Programming Logic',
    'core-programming-logic',
    'Start from zero: understand variables, types, array indexing, loops, and tracing code without guessing.',
    'beginner',
    'available',
    2,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111103',
    'Functions & Code Tracing Across Languages',
    'functions-code-tracing',
    'Practice reading, debugging, and explaining functions and scope in Python and JavaScript.',
    'beginner',
    'available',
    3,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111104',
    'Interactive Web & Async APIs',
    'interactive-web-async-apis',
    'Understand DOM events, responsive layouts, promises, and fetch error handling.',
    'intermediate',
    'available',
    4,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222205',
    '11111111-1111-4111-8111-111111111101',
    'Trees, Graphs & Dynamic Programming',
    'trees-graphs-dp',
    'Upcoming curriculum covering recursion trees, BFS/DFS graph traversal, and memoization.',
    'advanced',
    'coming_soon',
    5,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222206',
    '11111111-1111-4111-8111-111111111103',
    'C, C++ & Java Systems Foundations',
    'c-cpp-java-foundations',
    'Upcoming curriculum covering pointers, references, memory models, and object-oriented design.',
    'intermediate',
    'coming_soon',
    6,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222207',
    '11111111-1111-4111-8111-111111111105',
    'Foundations of Arithmetic & Linear Algebra',
    'foundations-arithmetic-algebra',
    'Practice order of operations, percentages, averages, and solving linear equations with exact verified answers.',
    'beginner',
    'available',
    7,
    true
  )
on conflict (slug) do update set
  subject_id = excluded.subject_id,
  title = excluded.title,
  description = excluded.description,
  difficulty_level = excluded.difficulty_level,
  availability_status = excluded.availability_status,
  sort_order = excluded.sort_order,
  is_published = excluded.is_published;

-- ---------------------------------------------------------------------------
-- 3. Lessons
-- ---------------------------------------------------------------------------
insert into public.lessons (
  id, course_id, title, slug, summary, content, content_by_level,
  difficulty_level, sequence_number, estimated_minutes, topic_slug, prerequisite_topic_slug, is_published
)
values
  (
    '33333333-3333-4333-8333-333333333301',
    '22222222-2222-4222-8222-222222222201',
    'Binary Search: Divide and Conquer on Sorted Arrays',
    'binary-search',
    'Discover how Binary Search finds target 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56] by eliminating half the search space each step.',
    E'Imagine looking up a word in a physical dictionary. You do not start at page 1 and flip one page at a time — you open near the middle, compare, and immediately discard the half that cannot contain your word.\n\nBinary Search works the exact same way on any sorted array:\n1. Set low = 0 (first index) and high = length - 1 (last index).\n2. Compute mid = Math.floor((low + high) / 2).\n3. Compare array[mid] with the target value.\n4. If equal, you found it! If array[mid] < target, discard the left half (low = mid + 1). If array[mid] > target, discard the right half (high = mid - 1).\n\nFor our core array [3, 8, 12, 17, 23, 31, 38, 42, 56] and target 31, notice how quickly the boundaries converge!',
    '{
      "beginner": "Think of a sorted array like numbered lockers in order from smallest to largest. Instead of opening every locker from index 0, check the middle locker first. In [3, 8, 12, 17, 23, 31, 38, 42, 56], index 4 holds 23. Since 23 is smaller than 31, every locker from index 0 to 4 must also be smaller than 31!",
      "intermediate": "Binary Search maintains an invariant: if the target exists in the array, it must lie within the inclusive index interval [low, high]. Updating low = mid + 1 or high = mid - 1 strictly shrinks the interval by at least one element and halves it on average, guaranteeing termination even when the target is absent.",
      "advanced": "Binary Search runs in O(log n) worst-case time and O(1) auxiliary space for iterative implementations. Key engineering considerations include avoiding signed 32-bit integer overflow via low + Math.floor((high - low) / 2), handling duplicates with lower_bound/upper_bound variants, and adapting predicates for monotonic search spaces."
    }'::jsonb,
    'beginner',
    1,
    15,
    'binary-search',
    'arrays-indexing',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    '22222222-2222-4222-8222-222222222201',
    'Linear Search & When Order Does Not Exist',
    'linear-search',
    'Learn how sequential scanning works on unsorted data and why its worst-case cost grows linearly.',
    E'When a list is unsorted, you cannot safely skip elements because any remaining position might hold your target.\n\nLinear Search checks index 0, then 1, then 2, stopping as soon as it finds a match or reaches the end of the array.\n- Best case: O(1) when the target is at index 0.\n- Worst case: O(n) when the target is at the last index or not present at all.',
    '{
      "beginner": "Linear Search is like reading a shuffled deck of cards from top to bottom until you spot the card you want.",
      "intermediate": "Linear Search requires no preprocessing and works on linked lists as well as unsorted arrays, taking at most n comparisons.",
      "advanced": "Compare cache locality of sequential array scanning vs binary search jumps on small n; for tiny arrays (e.g., n <= 16), linear search can outperform binary search in practice due to branch prediction."
    }'::jsonb,
    'beginner',
    2,
    10,
    'linear-search',
    'arrays-indexing',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333303',
    '22222222-2222-4222-8222-222222222201',
    'Time & Space Complexity (Big-O Intuition)',
    'big-o-complexity',
    'Measure how algorithm steps grow as input size n scales from 10 to 1,000,000.',
    E'Big-O notation describes how the number of operations grows relative to input size n, ignoring constant factors.\n- O(1): Constant time (array index lookup).\n- O(log n): Logarithmic time (Binary Search halves the work each step).\n- O(n): Linear time (single loop over n elements).\n- O(n^2): Quadratic time (nested loops comparing all pairs).',
    '{
      "beginner": "If doubling the list size doubles the work, that is O(n). If doubling the list size only adds ONE extra step, that is O(log n)!",
      "intermediate": "Always analyze both time complexity and auxiliary space complexity (extra memory allocated beyond the input).",
      "advanced": "Distinguish worst-case, average-case, and amortized bounds, and recognize when recursion stack frames add O(log n) or O(n) space."
    }'::jsonb,
    'intermediate',
    3,
    20,
    'big-o',
    'binary-search',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333304',
    '22222222-2222-4222-8222-222222222202',
    'Variables, Data Types & Values',
    'variables-data-types',
    'Understand how programs store numbers, text, and booleans using labeled variables.',
    E'A variable is a named container that stores a value in memory. Different data types represent different kinds of information:\n- Integer / Float: numbers used for counting and math.\n- String: text wrapped in quotes like "Learnwise".\n- Boolean: true or false decisions.\nUnderstanding types prevents subtle bugs like joining "3" + "1" into "31" instead of adding 3 + 1 = 4.',
    '{
      "beginner": "Think of a variable like a labeled jar: the label is the variable name, and what is inside is the value.",
      "intermediate": "Compare dynamic typing (Python, JS) with static typing (Java, C++, C) and watch out for implicit type coercion.",
      "advanced": "Understand value vs reference semantics and how immutable primitives differ from mutable objects in memory."
    }'::jsonb,
    'beginner',
    1,
    12,
    'variables-types',
    null,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333305',
    '22222222-2222-4222-8222-222222222202',
    'Arrays, Zero-Based Indexing & Loops',
    'arrays-indexing-loops',
    'Master 0-based array positions, length vs last index, and avoiding off-by-one errors.',
    E'Arrays store an ordered sequence of items in contiguous positions called indexes.\nCrucially, indexing starts at 0 in almost every mainstream language:\n- First element: index 0\n- Last element: index length - 1\nFor an array of 9 elements, valid indexes run from 0 through 8. Accessing index 9 goes out of bounds!',
    '{
      "beginner": "Imagine apartment floors starting at Ground Floor = 0. An array with 9 items has positions 0, 1, 2, 3, 4, 5, 6, 7, 8.",
      "intermediate": "Off-by-one bugs happen when loops use <= array.length instead of < array.length, or when mid calculations forget floor division.",
      "advanced": "Contiguous array storage enables O(1) random access via base_address + index * element_size."
    }'::jsonb,
    'beginner',
    2,
    15,
    'arrays-indexing',
    'variables-types',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333306',
    '22222222-2222-4222-8222-222222222203',
    'Functions, Parameters & Return Values',
    'functions-scope-tracing',
    'Trace how arguments flow into functions and why returning values differs from printing them.',
    E'A function packages a reusable computation:\n- Parameters are the input placeholders defined by the function.\n- Arguments are the actual values passed when calling it.\n- return hands a value back to the caller (and immediately exits the function), whereas print/console.log only displays text.',
    '{
      "beginner": "A function is like a blender: you put ingredients in (parameters), it blends them, and hands back a smoothie (return value).",
      "intermediate": "Local variables inside a function live in their own call-stack frame and do not automatically overwrite variables outside.",
      "advanced": "Understand pure functions, stack frames during recursion, and closure variable capture."
    }'::jsonb,
    'beginner',
    1,
    15,
    'functions-scope',
    'variables-types',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333307',
    '22222222-2222-4222-8222-222222222204',
    'DOM Manipulation & Event Listeners',
    'html-css-dom-basics',
    'Learn how JavaScript reads user input, updates the Document Object Model, and avoids XSS.',
    E'The browser parses HTML into a tree called the DOM.\nWith JavaScript, you select elements (document.querySelector), listen for events (addEventListener), and update text safely with textContent instead of innerHTML when rendering untrusted input.',
    '{
      "beginner": "Think of HTML as the skeleton, CSS as the styling, and the DOM as the live control panel JavaScript uses to update the page.",
      "intermediate": "Event bubbling allows a parent container to handle clicks for many child elements via event delegation.",
      "advanced": "Minimize layout thrashing by batching DOM reads/writes and always sanitize or escape user-supplied strings."
    }'::jsonb,
    'beginner',
    1,
    15,
    'dom-events',
    null,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333308',
    '22222222-2222-4222-8222-222222222204',
    'Asynchronous JavaScript, Promises & Fetch',
    'async-js-apis',
    'Understand async/await, HTTP status checks, and why fetch only rejects on network failure.',
    E'Network requests take time, so JavaScript handles them asynchronously with Promises and async/await.\nImportant rule: fetch() does NOT reject on HTTP 404 or 500! You must check response.ok before parsing response.json().',
    '{
      "beginner": "async/await lets you wait for a kitchen order without freezing the entire restaurant while it cooks.",
      "intermediate": "Always wrap awaited fetch calls in try/catch AND verify response.ok to handle both network drops and API error statuses.",
      "advanced": "Understand the microtask queue vs macrotask queue, AbortController timeouts, and avoiding sequential waterfall awaits."
    }'::jsonb,
    'intermediate',
    2,
    18,
    'async-js',
    'dom-events',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333309',
    '22222222-2222-4222-8222-222222222207',
    'Order of Operations & Arithmetic Expressions',
    'arithmetic-pemdas',
    'Evaluate multi-step expressions accurately using parentheses, exponents, multiplication/division, and addition/subtraction.',
    E'Order of operations keeps math unambiguous:\n1. Parentheses () first.\n2. Exponents (^) and roots (sqrt) next.\n3. Multiplication (*) and Division (/) left-to-right.\n4. Addition (+) and Subtraction (-) left-to-right.\n\nExample: In (12 + 8) * 3 - 4, evaluate 12 + 8 = 20 inside parentheses first, then 20 * 3 = 60, then 60 - 4 = 56.',
    '{
      "beginner": "Solve inside parentheses first, then powers, then multiply/divide left to right, and finally add/subtract.",
      "intermediate": "Watch out for left-to-right evaluation when division and multiplication appear together, such as 24 / 4 * 2 = 12.",
      "advanced": "Relate arithmetic precedence to expression parsing trees and operator precedence in compilers."
    }'::jsonb,
    'beginner',
    1,
    10,
    'arithmetic-pemdas',
    null,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333310',
    '22222222-2222-4222-8222-222222222207',
    'Solving Linear Equations Step by Step',
    'linear-equations',
    'Isolate unknown variables like x by applying balanced inverse operations on both sides of the equals sign.',
    E'An equation stays balanced when you perform the same operation on both sides.\nTo solve 2x + 5 = 15:\n1. Subtract 5 from both sides: 2x = 10.\n2. Divide both sides by 2: x = 5.\nAlways substitute your answer back into the original equation to verify: 2(5) + 5 = 15!',
    '{
      "beginner": "Think of an equation like a balanced scale: whatever you subtract or divide on the left, do the exact same on the right.",
      "intermediate": "When variables appear on both sides (like 5x - 3 = 2x + 9), collect variable terms on one side and constants on the other.",
      "advanced": "Identify edge cases such as contradictory equations (no solution) or identities (infinitely many solutions)."
    }'::jsonb,
    'beginner',
    2,
    12,
    'linear-equations',
    'arithmetic-pemdas',
    true
  )
on conflict (slug) do update set
  course_id = excluded.course_id,
  title = excluded.title,
  summary = excluded.summary,
  content = excluded.content,
  content_by_level = excluded.content_by_level,
  difficulty_level = excluded.difficulty_level,
  sequence_number = excluded.sequence_number,
  estimated_minutes = excluded.estimated_minutes,
  topic_slug = excluded.topic_slug,
  prerequisite_topic_slug = excluded.prerequisite_topic_slug,
  is_published = excluded.is_published;

-- ---------------------------------------------------------------------------
-- 4. Exercises (Public Metadata Only) + Private Exercise Solutions
-- ---------------------------------------------------------------------------
insert into public.exercises (id, lesson_id, title, question, exercise_type, difficulty_level, starter_data, is_demo_available)
values
  -- Binary Search Beginner (Preserved Prototype Exercise)
  (
    '44444444-4444-4444-8444-444444444401',
    '33333333-3333-4333-8333-333333333301',
    'Beginner Trace: Finding 31 in a Sorted Array',
    'Consider the sorted array [3, 8, 12, 17, 23, 31, 38, 42, 56] with target = 31. On the very first step (low = 0, high = 8), what is the midpoint index and value, which half of the array can we eliminate, and why?',
    'interactive_trace',
    'beginner',
    '{
      "array": [3, 8, 12, 17, 23, 31, 38, 42, 56],
      "target": 31,
      "initial_low": 0,
      "initial_high": 8,
      "supports_demo_mode": true,
      "demo_policy": { "max_turns": 3, "max_hints": 2 }
    }'::jsonb,
    true
  ),
  -- Binary Search Intermediate
  (
    '44444444-4444-4444-8444-444444444402',
    '33333333-3333-4333-8333-333333333301',
    'Intermediate Boundaries: Updating low and high Safely',
    'Using [3, 8, 12, 17, 23, 31, 38, 42, 56] with target = 31: after eliminating the left half on step 1, what are the new low, high, and mid indexes on step 2? Also explain why we write low = mid + 1 instead of low = mid.',
    'interactive_trace',
    'intermediate',
    '{
      "array": [3, 8, 12, 17, 23, 31, 38, 42, 56],
      "target": 31,
      "initial_low": 5,
      "initial_high": 8,
      "supports_demo_mode": true,
      "demo_policy": { "max_turns": 3, "max_hints": 2 }
    }'::jsonb,
    true
  ),
  -- Binary Search Advanced
  (
    '44444444-4444-4444-8444-444444444403',
    '33333333-3333-4333-8333-333333333301',
    'Advanced Challenge: Complexity, Overflow & Loop Invariant',
    'In Binary Search on an array of n elements (including [3, 8, 12, 17, 23, 31, 38, 42, 56]): (1) What are the worst-case time and auxiliary space complexities for iterative Binary Search? (2) Why is mid = low + Math.floor((high - low) / 2) preferred over (low + high) / 2 in fixed-width integer languages? (3) What happens if the loop condition is low < high instead of low <= high when searching for 31?',
    'complexity_analysis',
    'advanced',
    '{
      "array": [3, 8, 12, 17, 23, 31, 38, 42, 56],
      "target": 31,
      "initial_low": 0,
      "initial_high": 8,
      "supports_demo_mode": true,
      "demo_policy": { "max_turns": 3, "max_hints": 2 }
    }'::jsonb,
    true
  ),
  -- Linear Search
  (
    '44444444-4444-4444-8444-444444444404',
    '33333333-3333-4333-8333-333333333302',
    'Comparing Linear Search vs Binary Search',
    'You are given an unsorted array [42, 8, 31, 3, 23]. Why can you NOT run Binary Search directly on this array, and how many comparisons does Linear Search take in the worst case to check if 99 is present?',
    'concept_check',
    'beginner',
    '{"array": [42, 8, 31, 3, 23], "target": 99}'::jsonb,
    false
  ),
  -- Big-O Complexity
  (
    '44444444-4444-4444-8444-444444444405',
    '33333333-3333-4333-8333-333333333303',
    'Scaling from 1,000 to 1,000,000 Elements',
    'A sorted array grows from 1,024 elements to 1,048,576 elements (about 1,000x larger). Approximately how many comparisons does Binary Search need for 1,048,576 elements in the worst case, and why does it grow so slowly compared to Linear Search?',
    'complexity_analysis',
    'intermediate',
    '{"n_small": 1024, "n_large": 1048576}'::jsonb,
    false
  ),
  -- Variables & Data Types
  (
    '44444444-4444-4444-8444-444444444406',
    '33333333-3333-4333-8333-333333333304',
    'Strings vs Numbers Trace',
    'Suppose score = "10" (a string) and bonus = 5 (a number). Why might score + bonus produce "105" instead of 15 in JavaScript or cause an error in Python, and how do you fix it?',
    'code_reasoning',
    'beginner',
    '{"snippet": "score = \"10\"\nbonus = 5\ntotal = score + bonus"}'::jsonb,
    false
  ),
  -- Arrays & Zero-Based Indexing
  (
    '44444444-4444-4444-8444-444444444407',
    '33333333-3333-4333-8333-333333333305',
    'Fixing an Off-By-One Array Bug',
    'Given nums = [3, 8, 12, 17, 23, 31, 38, 42, 56] (length 9), a student sets high = nums.length (9) and tries to access nums[high]. What happens, and what should the initial high index be?',
    'debugging',
    'beginner',
    '{"array": [3, 8, 12, 17, 23, 31, 38, 42, 56]}'::jsonb,
    false
  ),
  -- Functions & Scope
  (
    '44444444-4444-4444-8444-444444444408',
    '33333333-3333-4333-8333-333333333306',
    'Return vs Print Debugging',
    'A function doubleValue(x) prints x * 2 inside the function body, but has no return statement. When the caller runs result = doubleValue(7) and then computes result + 1, why does it fail or produce undefined/None?',
    'debugging',
    'beginner',
    '{"snippet": "function doubleValue(x) {\n  console.log(x * 2);\n}\nconst result = doubleValue(7);\nconsole.log(result + 1);"}'::jsonb,
    false
  ),
  -- DOM Manipulation
  (
    '44444444-4444-4444-8444-444444444409',
    '33333333-3333-4333-8333-333333333307',
    'Safe DOM Rendering',
    'You want to display a student''s display_name inside a <h2 id="greeting"></h2> element. Why should you set element.textContent instead of element.innerHTML?',
    'concept_check',
    'beginner',
    '{"snippet": "greeting.innerHTML = userDisplayName;"}'::jsonb,
    false
  ),
  -- Async JS
  (
    '44444444-4444-4444-8444-444444444410',
    '33333333-3333-4333-8333-333333333308',
    'Handling HTTP Errors with fetch()',
    'Your code uses try { const res = await fetch("/api/lessons/missing"); const data = await res.json(); } catch (err) { showError(); }. If the server responds with HTTP 404 JSON, why does the catch block NOT automatically run for the 404 status, and what check is missing?',
    'debugging',
    'intermediate',
    '{"snippet": "const res = await fetch(\"/api/lessons/missing\");\nconst data = await res.json();"}'::jsonb,
    false
  ),
  -- Math: Arithmetic
  (
    '44444444-4444-4444-8444-444444444411',
    '33333333-3333-4333-8333-333333333309',
    'Evaluate Order of Operations',
    'Evaluate (12 + 8) * 3 - 4 step by step and enter the final exact number.',
    'concept_check',
    'beginner',
    '{"expression": "(12 + 8) * 3 - 4"}'::jsonb,
    false
  ),
  -- Math: Linear Equations
  (
    '44444444-4444-4444-8444-444444444412',
    '33333333-3333-4333-8333-333333333310',
    'Solve for x in 2x + 5 = 15',
    'Solve the linear equation 2x + 5 = 15 for x and show or state the value of x.',
    'concept_check',
    'beginner',
    '{"equation": "2x + 5 = 15"}'::jsonb,
    false
  )
on conflict (id) do update set
  lesson_id = excluded.lesson_id,
  title = excluded.title,
  question = excluded.question,
  exercise_type = excluded.exercise_type,
  difficulty_level = excluded.difficulty_level,
  starter_data = excluded.starter_data,
  is_demo_available = excluded.is_demo_available;

-- Private Solutions (Server-only table protected by RLS)
insert into public.exercise_solutions (exercise_id, expected_answer, evaluation_config, hint_templates, solution_explanation)
values
  (
    '44444444-4444-4444-8444-444444444401',
    'mid = 4, value = 23; eliminate the left half (indexes 0..4) because 23 < 31 in a sorted array',
    '{
      "verifier": "binary_search_step1",
      "array": [3, 8, 12, 17, 23, 31, 38, 42, 56],
      "target": 31,
      "expected_mid_index": 4,
      "expected_mid_value": 23,
      "expected_eliminated_half": "left",
      "expected_new_low": 5,
      "expected_new_high": 8
    }'::jsonb,
    '[
      "Start with low = 0 and high = 8. Compute mid = Math.floor((0 + 8) / 2). What number sits at that middle index in [3, 8, 12, 17, 23, 31, 38, 42, 56]?",
      "Since index 4 holds 23 and the array is sorted in ascending order, compare 23 with target 31: can 31 possibly exist at index 4 or to its left?"
    ]'::jsonb,
    'At low = 0 and high = 8, mid = floor((0 + 8) / 2) = 4, and array[4] = 23. Because 23 < 31 and the array is sorted, every element at indexes 0 through 4 is smaller than 31. So we eliminate the left half [0..4] and update low = mid + 1 = 5 (keeping high = 8). Next, mid = floor((5 + 8) / 2) = 6 (38 > 31, eliminate right half [6..8]), then low = 5, high = 5 gives mid = 5 where array[5] = 31!'
  ),
  (
    '44444444-4444-4444-8444-444444444402',
    'low = 5, high = 8, mid = 6 (value 38); low = mid + 1 avoids infinite loop when low and high are adjacent',
    '{
      "verifier": "binary_search_step2",
      "array": [3, 8, 12, 17, 23, 31, 38, 42, 56],
      "target": 31,
      "expected_low": 5,
      "expected_high": 8,
      "expected_mid_index": 6,
      "expected_mid_value": 38,
      "required_concepts": ["infinite loop", "already checked", "mid + 1"]
    }'::jsonb,
    '[
      "After discarding indexes 0..4, the remaining search interval starts right after index 4. Compute mid = Math.floor((low + high) / 2).",
      "Think about what happens when low = 5 and high = 6 if you write low = mid instead of low = mid + 1: what is floor((5 + 6) / 2)?"
    ]'::jsonb,
    'On step 2, low = 5 and high = 8, so mid = floor((5 + 8) / 2) = 6 (array[6] = 38). Since 38 > 31, we update high = mid - 1 = 5. Writing low = mid + 1 (and high = mid - 1) is essential because we already checked array[mid] and because when low = 5, high = 6, mid = 5 — setting low = mid would leave [5, 6] unchanged forever in an infinite loop.'
  ),
  (
    '44444444-4444-4444-8444-444444444403',
    'O(log n) time, O(1) space; low + floor((high - low)/2) prevents signed integer overflow; low < high stops before checking final single element at index 5 unless checked post-loop',
    '{
      "verifier": "binary_search_advanced",
      "required_concepts": ["O(log n)", "O(1)", "overflow", "low <= high", "post-loop"]
    }'::jsonb,
    '[
      "Count how many times n can be halved before reaching 1, and notice iterative Binary Search only keeps low, high, and mid variables.",
      "Trace low = 5, high = 5 when searching for 31: if the while condition is low < high instead of low <= high, does the loop body execute when low == high?"
    ]'::jsonb,
    '1) Worst-case time is O(log n) because each iteration halves the search space; iterative auxiliary space is O(1). 2) Computing low + Math.floor((high - low) / 2) prevents (low + high) from exceeding 2^31 - 1 in fixed-width signed integers. 3) On [3..56] searching for 31, step 3 reaches low = 5, high = 5. With while (low < high), the loop exits before checking index 5, so you would miss 31 unless you add a post-loop check array[low] === target.'
  ),
  (
    '44444444-4444-4444-8444-444444444404',
    'Binary Search requires sorted order to eliminate half; Linear Search takes 5 comparisons for 5 elements when 99 is absent',
    '{
      "verifier": "keyword_concept",
      "keywords": ["sorted", "5"]
    }'::jsonb,
    '[
      "If the array is [42, 8, 31, 3, 23] and you look at the middle element 31, does knowing 31 > 23 guarantee 23 cannot be on the right?",
      "Count every element in [42, 8, 31, 3, 23] when searching for 99."
    ]'::jsonb,
    'Binary Search depends on sorted order so comparing the middle element lets you discard half the array safely. On an unsorted array like [42, 8, 31, 3, 23], Linear Search must check all 5 elements before concluding 99 is absent.'
  ),
  (
    '44444444-4444-4444-8444-444444444405',
    'About 20 comparisons (log2(1,048,576) = 20) because each comparison cuts the remaining space in half',
    '{
      "verifier": "keyword_concept",
      "keywords": ["20", "half"]
    }'::jsonb,
    '[
      "Notice 1,024 = 2^10 (10 halvings) and 1,048,576 = 1,024 * 1,024 = 2^20.",
      "Each step of Binary Search eliminates half the elements — what is log2(1,048,576)?"
    ]'::jsonb,
    'Because 1,048,576 = 2^20, Binary Search needs at most about 20–21 comparisons, whereas Linear Search could need 1,048,576 comparisons! Halving the search space on every step gives logarithmic O(log n) growth.'
  ),
  (
    '44444444-4444-4444-8444-444444444406',
    'score is a string so + concatenates in JS or raises TypeError in Python; convert score to a number first (Number(score) or int(score))',
    '{
      "verifier": "keyword_concept",
      "keywords": ["string", "number", "int"]
    }'::jsonb,
    '[
      "Look at the quotes around \"10\". Is score stored as a numeric value or text?",
      "In JavaScript, + between a string and number concatenates text; in Python, it raises TypeError. How do you convert \"10\" into the number 10?"
    ]'::jsonb,
    '\"10\" is a string, not a number. In JavaScript, \"10\" + 5 coerces 5 to a string and yields \"105\"; in Python it raises a TypeError. Convert the string explicitly with Number(score) in JS or int(score) in Python before adding.'
  ),
  (
    '44444444-4444-4444-8444-444444444407',
    'Index 9 is out of bounds (undefined / IndexError); initial high must be nums.length - 1 = 8',
    '{
      "verifier": "keyword_concept",
      "keywords": ["8", "length - 1", "out of bounds"]
    }'::jsonb,
    '[
      "Count the indexes of a 9-element array starting from 0.",
      "The 9th element sits at index 8. What is nums.length - 1?"
    ]'::jsonb,
    'Because arrays are 0-indexed, a 9-element array uses indexes 0 through 8. Accessing nums[9] goes out of bounds (undefined in JS, IndexError in Python). Set high = nums.length - 1 (8).'
  ),
  (
    '44444444-4444-4444-8444-444444444408',
    'console.log prints to output but returns undefined/None; add return x * 2 inside doubleValue',
    '{
      "verifier": "keyword_concept",
      "keywords": ["return", "undefined"]
    }'::jsonb,
    '[
      "Printing to the console shows text on screen, but does it send a value back to the caller?",
      "Replace or pair console.log(x * 2) with the keyword that sends the value back from the function."
    ]'::jsonb,
    'console.log/print only outputs text and does not return a value to the caller, so result becomes undefined (or None in Python). Adding return x * 2 passes 14 back to result so result + 1 evaluates to 15.'
  ),
  (
    '44444444-4444-4444-8444-444444444409',
    'textContent inserts plain text safely and prevents XSS script injection, whereas innerHTML parses HTML/scripts',
    '{
      "verifier": "keyword_concept",
      "keywords": ["textContent", "XSS", "HTML"]
    }'::jsonb,
    '[
      "What happens if a user sets their display_name to contain <img src=x onerror=alert(1)>?",
      "One property treats the value as literal text; the other parses it as live HTML markup."
    ]'::jsonb,
    'Using innerHTML parses user-controlled strings as HTML, creating Cross-Site Scripting (XSS) vulnerabilities if someone includes malicious tags or event handlers. textContent treats the string as literal text.'
  ),
  (
    '44444444-4444-4444-8444-444444444410',
    'fetch only rejects on network failures, not HTTP error statuses like 404/500; check if (!res.ok) throw new Error(...)',
    '{
      "verifier": "keyword_concept",
      "keywords": ["res.ok", "404", "reject"]
    }'::jsonb,
    '[
      "When the server replies with a 404 status, the network request itself succeeded in reaching the server.",
      "Which boolean property on the Response object tells you whether status is 200-299?"
    ]'::jsonb,
    'fetch() only rejects its Promise on network errors (e.g., offline or DNS failure), not on HTTP error codes like 404 or 500. You must check if (!res.ok) and throw an error explicitly before trusting the response.'
  ),
  (
    '44444444-4444-4444-8444-444444444411',
    '56',
    '{"verifier": "math_answer", "problem": "(12 + 8) * 3 - 4"}'::jsonb,
    '[
      "Start inside the parentheses: what is 12 + 8?",
      "Multiply that sum by 3 before subtracting 4."
    ]'::jsonb,
    'First add inside parentheses: 12 + 8 = 20. Next multiply: 20 * 3 = 60. Finally subtract: 60 - 4 = 56.'
  ),
  (
    '44444444-4444-4444-8444-444444444412',
    'x = 5',
    '{"verifier": "math_answer", "problem": "2x + 5 = 15"}'::jsonb,
    '[
      "Subtract 5 from both sides to isolate the 2x term.",
      "Divide both sides of 2x = 10 by 2."
    ]'::jsonb,
    'Subtract 5 from both sides: 2x = 10. Divide both sides by 2: x = 5. Check: 2(5) + 5 = 15.'
  )
on conflict (exercise_id) do update set
  expected_answer = excluded.expected_answer,
  evaluation_config = excluded.evaluation_config,
  hint_templates = excluded.hint_templates,
  solution_explanation = excluded.solution_explanation;

-- ---------------------------------------------------------------------------
-- 5. Achievements
-- ---------------------------------------------------------------------------
insert into public.achievements (id, slug, name, description, criteria)
values
  (
    '55555555-5555-4555-8555-555555555501',
    'first-session',
    'First Concept Explored',
    'Completed your first guided learning session in Learnwise.',
    '{"min_completed_sessions": 1}'::jsonb
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    'binary-search-solver',
    'Divide & Conquer Thinker',
    'Verified a correct step or solution in the Binary Search lesson.',
    '{"topic_slug": "binary-search", "min_correct": 1}'::jsonb
  ),
  (
    '55555555-5555-4555-8555-555555555503',
    'independent-reasoner',
    'Independent Reasoner',
    'Solved an exercise correctly without using any hints.',
    '{"correct_without_hints": 1}'::jsonb
  ),
  (
    '55555555-5555-4555-8555-555555555504',
    'topic-mastered',
    'Concept Mastered',
    'Reached Mastered status (multiple verified attempts >= 80%) in any topic.',
    '{"min_mastered_topics": 1}'::jsonb
  )
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  criteria = excluded.criteria;

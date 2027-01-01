// Repairs 16 older problems that no correct solution could pass.
//   node scripts/repair_problems.js            shows what would change, writes nothing
//   node scripts/repair_problems.js --write    saves a backup next to this script, then updates (needs MONGODB_URI)
import fs from "fs";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";

// Players' code comes before the driver, so the types they use must be part of the starter code.
const LIST = `struct ListNode {
    int val;
    ListNode *next;
    ListNode() : val(0), next(nullptr) {}
    ListNode(int x) : val(x), next(nullptr) {}
    ListNode(int x, ListNode *next) : val(x), next(next) {}
};

`;
const TREE = `struct TreeNode {
    int val;
    TreeNode *left;
    TreeNode *right;
    TreeNode() : val(0), left(nullptr), right(nullptr) {}
    TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
    TreeNode(int x, TreeNode *left, TreeNode *right) : val(x), left(left), right(right) {}
};

`;
const NODE = `class Node {
public:
    int val;
    vector<Node*> neighbors;
    Node() : val(0) {}
    Node(int x) : val(x) {}
};

`;

const LIST_IO = `ListNode* buildList(int n) {
    ListNode head;
    ListNode* tail = &head;
    while (n-- > 0) {
        int val; cin >> val;
        tail = tail->next = new ListNode(val);
    }
    return head.next;
}

void printList(ListNode* head) {
    for (ListNode* p = head; p; p = p->next) cout << (p == head ? "" : " ") << p->val;
    cout << endl;
}

`;
// Trees are two lines: a count, then the values level by level with "null" for gaps.
const TREE_IO = `TreeNode* readTree() {
    string line, value;
    getline(cin >> ws, line);
    getline(cin >> ws, line);
    istringstream values(line);
    auto next = [&]() -> TreeNode* {
        return values >> value && value != "null" ? new TreeNode(stoi(value)) : nullptr;
    };
    TreeNode* root = next();
    queue<TreeNode*> parents;
    if (root) parents.push(root);
    while (!parents.empty()) {
        TreeNode* parent = parents.front(); parents.pop();
        if ((parent->left = next())) parents.push(parent->left);
        if ((parent->right = next())) parents.push(parent->right);
    }
    return root;
}

`;
const mainFor = (body, object = "Solution sol;") =>
  `int main() {\n    int t; cin >> t;\n    ${object}\n    while (t--) {\n${body}    }\n    return 0;\n}`;

const CODEC_DRIVER = `${TREE_IO}void printTree(TreeNode* root) {
    vector<string> values;
    queue<TreeNode*> level;
    level.push(root);
    while (!level.empty()) {
        TreeNode* node = level.front(); level.pop();
        values.push_back(node ? to_string(node->val) : "null");
        if (node) { level.push(node->left); level.push(node->right); }
    }
    while (!values.empty() && values.back() == "null") values.pop_back();
    for (size_t i = 0; i < values.size(); i++) cout << (i ? " " : "") << values[i];
    cout << endl;
}

${mainFor("        printTree(codec.deserialize(codec.serialize(readTree())));\n", "Codec codec;")}`;

// Line i lists the neighbours of node i.
const GRAPH_DRIVER = `void collect(Node* node, map<int, Node*>& seen) {
    if (!node || seen.count(node->val)) return;
    seen[node->val] = node;
    for (Node* next : node->neighbors) collect(next, seen);
}

${mainFor(`        int n; cin >> n;
        cin.ignore();
        vector<Node*> nodes(n + 1);
        for (int i = 1; i <= n; i++) nodes[i] = new Node(i);
        for (int i = 1; i <= n; i++) {
            string line; getline(cin, line);
            istringstream ids(line);
            for (int id; ids >> id;) nodes[i]->neighbors.push_back(nodes[id]);
        }
        map<int, Node*> original, copy;
        Node* first = n ? nodes[1] : nullptr;
        collect(first, original);
        collect(sol.cloneGraph(first), copy);
        for (auto& [val, node] : copy) {
            if (original[val] == node) { cout << "node " << val << " was not copied" << endl; continue; }
            for (size_t i = 0; i < node->neighbors.size(); i++) cout << (i ? " " : "") << node->neighbors[i]->val;
            cout << endl;
        }
`)}`;

const onlyMain = (code) => code.slice(code.indexOf("int main()"));
const list = { types: LIST, driver: (code) => LIST_IO + onlyMain(code) };
const tree = {
  types: TREE,
  driver: (code) =>
    TREE_IO +
    onlyMain(code)
      .replace(/string s1, s2;\s*/, "")
      .replace(/(string s; )?getline\(cin >> ws, s\d?\);\s*/g, "")
      .replace(/buildTree\(s\d?\)/g, "readTree()"),
};
const breaks = (text) => text.replaceAll("\\n", "\n");

const REPAIRS = {
  "merge-two-sorted-lists": list,
  "add-two-numbers": list,
  "remove-nth-node-from-end-of-list": list,
  "rotate-list": list,
  "reverse-linked-list-ii": list,
  "merge-k-sorted-lists": list,
  "binary-tree-inorder-traversal": tree,
  "same-tree": tree,
  "symmetric-tree": tree,
  "minimum-depth-of-binary-tree": tree,
  "serialize-and-deserialize-binary-tree": { types: TREE, driver: () => CODEC_DRIVER },
  "clone-graph": { types: NODE, driver: () => GRAPH_DRIVER },
  "n-queens": { driver: (code) => code.replace("cin >> nc;", "cin >> n;") },
  // The driver sorts its output, but the expected answers were not sorted.
  subsets: { test: (t) => ({ ...t, output: "\n1\n1 2\n1 2 3\n1 3\n2\n2 3\n3\n" }) },
  "group-anagrams": { test: (t) => ({ ...t, output: "ate eat tea\nbat\nnat tan\n" }) },
  // Its tests hold the characters \ and n instead of line breaks.
  "two-sum": {
    test: (t) => ({ ...t, input: breaks(t.input), output: breaks(t.output) }),
    node: (code) => code.replace("= twoSum(", "= new Solution().twoSum("),
  },
};
export const slugs = Object.keys(REPAIRS);

/** Returns the repaired fields; running it on a repaired problem changes nothing. */
export function repair({ slug, boilerplates, driverCode, testcases }) {
  const { types = "", driver = (c) => c, node = (c) => c, test = (t) => t } = REPAIRS[slug];
  const edit = (items, change) => items.map((i) => ({ ...i, code: (change[i.language] ?? ((c) => c))(i.code) }));
  return {
    boilerplates: edit(boilerplates, { cpp: (c) => (c.startsWith(types) ? c : types + c) }),
    driverCode: edit(driverCode, { cpp: driver, node }),
    testcases: testcases.map(test),
  };
}

async function main() {
  dotenv.config();
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "codearena", autoIndex: false, autoCreate: false });
  const problems = mongoose.connection.db.collection("problems");
  const before = await problems.find({ slug: { $in: slugs }, isDeleted: false }).toArray();
  const changed = before
    .map((p) => ({ _id: p._id, slug: p.slug, old: p, fields: repair(p) }))
    .filter(({ old, fields }) => Object.keys(fields).some((k) => JSON.stringify(old[k]) !== JSON.stringify(fields[k])));
  console.log(`${changed.length} of ${before.length} problems need repair: ${changed.map((c) => c.slug).join(", ")}`);

  if (process.argv.includes("--write") && changed.length) {
    const backup = fileURLToPath(new URL(`./repair_backup_${Date.now()}.json`, import.meta.url));
    fs.writeFileSync(backup, mongoose.mongo.BSON.EJSON.stringify(changed.map((c) => c.old)));
    console.log(`Backup: ${backup}`);
    for (const { _id, fields } of changed) await problems.updateOne({ _id }, { $set: fields });
    console.log("Updated.");
  }
  await mongoose.disconnect();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

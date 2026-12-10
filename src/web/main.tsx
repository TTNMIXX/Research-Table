import { render } from 'preact';
import { App as McpApp } from '@modelcontextprotocol/ext-apps';
import { ResearchTableView } from './App';
import './styles.css';

const mcpApp = new McpApp(
  { name: 'Research-Table', version: '1.0.0' },
  {},
  { autoResize: true },
);

const root = document.getElementById('app');
if (root) {
  render(<ResearchTableView mcpApp={mcpApp} />, root);
}

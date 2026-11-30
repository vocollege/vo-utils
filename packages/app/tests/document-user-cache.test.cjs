const test = require('node:test');
const assert = require('node:assert/strict');
const { gql } = require('@apollo/client');
const GraphClient = require('../dist/modules/VoApi/GraphClient').default;

test('each diploma keeps its printed educator name when the author has the same account ID', () => {
  const { cache } = GraphClient.createGraphClient('http://localhost/graphql');
  const query = gql`
    query Diploma($id: ID!) {
      certLanguageRepresentativeDiploma(id: $id) {
        id
        educator1: documentEducator1 { id name type }
        author: documentAuthor { id name type }
      }
    }
  `;
  const account = { __typename: 'CertDocumentUser', id: '7', type: 'user' };
  const author = { ...account, name: 'test.utbildare' };

  function writeDiploma(id, printedName) {
    cache.writeQuery({
      query, variables: { id },
      data: { certLanguageRepresentativeDiploma: {
        __typename: 'LanguageRepresentativeDiploma', id,
        educator1: { ...account, name: printedName }, author,
      } },
    });
  }
  function checkDiploma(id, printedName) {
    const { certLanguageRepresentativeDiploma: diploma } = cache.readQuery({ query, variables: { id } });
    assert.equal(diploma.educator1.name, printedName);
    assert.equal(diploma.author.name, author.name);
  }

  writeDiploma('1', 'Anna Andersson');
  checkDiploma('1', 'Anna Andersson');
  writeDiploma('2', 'Anna Berg');
  checkDiploma('2', 'Anna Berg');
  checkDiploma('1', 'Anna Andersson');
});
